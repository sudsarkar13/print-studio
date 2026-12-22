//! Runs print jobs: one at a time, at a pace the printer can follow, stopping on any fault.

use std::future::Future;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex as StdMutex};
use std::time::Duration;

use serde::Serialize;
use tokio::sync::{Mutex, mpsc, watch};
use tokio::time::{sleep, timeout};

use crate::protocol::{self, HeatStep, MAX_ROWS, Message, Parser, ROW_BYTES, Status};

/// Bytes to the printer.
pub trait Link: Send + Sync + 'static {
    fn write(&self, bytes: &[u8]) -> impl Future<Output = Result<(), String>> + Send;
    fn close(&self) -> impl Future<Output = ()> + Send;
}

/// Finds and opens links. The receiver carries the printer's replies and ends when the link drops.
pub trait Connector: Send + Sync + 'static {
    type Link: Link;
    fn open(&self, id: &str) -> impl Future<Output = Result<(Self::Link, mpsc::UnboundedReceiver<Vec<u8>>), String>> + Send;
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Phase {
    #[default]
    Disconnected,
    Connecting,
    Ready,
    Sending,
    Finishing,
}

/// Everything the screen shows about the printer.
#[derive(Clone, Debug, Default, Serialize)]
pub struct State {
    pub phase: Phase,
    pub name: Option<String>,
    pub status: Option<Status>,
    /// 0 to 1 while a job is being sent.
    pub progress: f64,
    pub error: Option<String>,
    /// What the last job did.
    pub notice: Option<String>,
}

pub struct Job {
    /// 48 bytes per row, leftmost dot in the lowest bit.
    pub rows: Vec<u8>,
    pub copies: u8,
    pub heat: Vec<HeatStep>,
    pub feed_mm: f64,
    /// Pulled back before the first row, to use the blank paper left by the last print.
    pub back_mm: f64,
}

pub struct Timing {
    pub chunk: Duration,
    /// Longer rest after each 4 KB, so the printer's small buffer can drain.
    pub rest: Duration,
    pub settle: Duration,
    pub poll: Duration,
    pub reply: Duration,
    pub flow: Duration,
    pub write: Duration,
    pub finish: Duration,
}

impl Default for Timing {
    fn default() -> Self {
        let ms = Duration::from_millis;
        Self { chunk: ms(25), rest: ms(250), settle: ms(2000), poll: ms(1000), reply: ms(3000), flow: ms(20_000), write: ms(10_000), finish: ms(60_000) }
    }
}

const REST_EVERY: usize = 4096;
/// The printer can take several seconds to wake, and questions sent before then are lost.
const CONNECT_TRIES: usize = 4;
const NO_ANSWER: &str = "The printer is not answering. Check that its light is on and the iPrint app on your phone is closed, then try again.";
const DROPPED: &str = "The printer disconnected. Check the paper before printing again.";

#[derive(Clone, Default)]
struct Replies {
    /// Goes up with each status, so a waiter can tell a fresh one from an old one.
    count: u64,
    status: Option<Status>,
    paused: bool,
    closed: bool,
}

struct Session<L> {
    link: L,
    replies: watch::Receiver<Replies>,
}

pub struct Printer<C: Connector> {
    connector: C,
    timing: Timing,
    state: Arc<StdMutex<State>>,
    changed: Arc<dyn Fn(&State) + Send + Sync>,
    session: Mutex<Option<Session<C::Link>>>,
    /// The printer to use, kept after a disconnect so printing can reopen it.
    chosen: StdMutex<Option<(String, String)>>,
    cancelled: AtomicBool,
}

impl<C: Connector> Printer<C> {
    pub fn new(connector: C, timing: Timing, changed: impl Fn(&State) + Send + Sync + 'static) -> Self {
        Self {
            connector,
            timing,
            state: Arc::default(),
            changed: Arc::new(changed),
            session: Mutex::new(None),
            chosen: StdMutex::new(None),
            cancelled: AtomicBool::new(false),
        }
    }

    pub fn connector(&self) -> &C {
        &self.connector
    }

    pub fn state(&self) -> State {
        self.state.lock().unwrap().clone()
    }

    /// True while paper is moving. Nothing may restart the app then.
    pub fn busy(&self) -> bool {
        matches!(self.state.lock().unwrap().phase, Phase::Connecting | Phase::Sending | Phase::Finishing)
    }

    fn update(&self, change: impl FnOnce(&mut State)) {
        update(&self.state, &*self.changed, change);
    }

    /// Use a printer from an earlier visit without holding the link until something prints.
    pub fn remember(&self, id: String, name: String) {
        *self.chosen.lock().unwrap() = Some((id, name.clone()));
        self.update(|s| s.name = Some(name));
    }

    pub async fn forget(&self) {
        *self.chosen.lock().unwrap() = None;
        self.drop_session(&mut *self.session.lock().await).await;
        self.update(|s| *s = State::default());
    }

    pub async fn connect(&self, id: String, name: String) -> Result<(), String> {
        let mut session = self.session.try_lock().map_err(|_| "The printer is busy.")?;
        self.update(|s| *s = State { phase: Phase::Connecting, name: Some(name.clone()), ..State::default() });
        match self.open(&mut session, &id).await {
            Ok(()) => {
                *self.chosen.lock().unwrap() = Some((id, name));
                self.update(|s| s.phase = Phase::Ready);
                Ok(())
            }
            Err(error) => {
                self.drop_session(&mut session).await;
                self.update(|s| *s = State { name: s.name.take(), error: Some(error.clone()), ..State::default() });
                Err(error)
            }
        }
    }

    /// Keeps the battery and paper display current, and notices a printer that went to sleep.
    pub async fn refresh(&self) {
        let Ok(mut guard) = self.session.try_lock() else { return };
        let Some(session) = guard.as_mut() else { return };
        if self.query(session).await.is_err() && self.query(session).await.is_err() {
            self.drop_session(&mut guard).await;
            self.update(|s| {
                s.phase = Phase::Disconnected;
                s.status = None;
            });
        }
    }

    pub fn cancel(&self) {
        self.cancelled.store(true, Ordering::Relaxed);
    }

    pub async fn print(&self, job: Job) -> Result<(), String> {
        let mut session = self.session.try_lock().map_err(|_| "The printer is still busy with the last print.")?;
        self.cancelled.store(false, Ordering::Relaxed);
        self.update(|s| {
            s.phase = Phase::Sending;
            s.progress = 0.0;
            s.error = None;
            s.notice = None;
        });
        let result = self.run(&mut session, &job).await;
        let dropped = session.as_ref().is_none_or(|s| s.replies.borrow().closed || s.replies.borrow().status.is_none());
        if dropped {
            self.drop_session(&mut session).await;
        }
        self.update(|s| {
            s.phase = if dropped { Phase::Disconnected } else { Phase::Ready };
            match &result {
                Ok(()) if self.cancelled.load(Ordering::Relaxed) => s.notice = Some("Print stopped.".into()),
                Ok(()) if job.copies > 1 => s.notice = Some(format!("Printed {} copies.", job.copies)),
                Ok(()) => s.notice = Some("Printed.".into()),
                Err(error) => s.error = Some(error.clone()),
            }
        });
        result
    }

    async fn run(&self, slot: &mut Option<Session<C::Link>>, job: &Job) -> Result<(), String> {
        if job.rows.is_empty() || job.rows.len() % ROW_BYTES != 0 {
            return Err("There is nothing to print.".into());
        }
        if job.rows.len() / ROW_BYTES > MAX_ROWS {
            return Err("This is longer than 50 cm. Split it into shorter prints.".into());
        }
        if slot.as_ref().is_none_or(|s| s.replies.borrow().closed) {
            let (id, _) = self.chosen.lock().unwrap().clone().ok_or("Connect the printer first.")?;
            self.drop_session(slot).await;
            self.open(slot, &id).await?;
        }
        let session = slot.as_mut().ok_or(NO_ANSWER)?;
        let before = self.query(session).await?;
        if let Some(fault) = before.fault() {
            return Err(fault.into());
        }
        if before.printing {
            return Err("The printer is still busy with the last print. Try again in a moment.".into());
        }

        let mut copy = protocol::heated_rows(&job.rows, &job.heat);
        copy.extend(protocol::feed_frames(job.feed_mm));
        let copies = usize::from(job.copies.clamp(1, 20));
        let chunks = protocol::pack_frames(protocol::back_frames(job.back_mm).into_iter().chain(std::iter::repeat_n(copy, copies).flatten()));
        let total: usize = chunks.iter().map(Vec::len).sum();
        let (mut sent, mut since_rest) = (0, 0);
        for chunk in &chunks {
            if self.cancelled.load(Ordering::Relaxed) {
                break;
            }
            self.wait_while_paused(session).await?;
            // The printer can report trouble on its own partway through. Stop heating at once.
            let status = session.replies.borrow().status;
            if let Some(fault) = status.and_then(|s| s.fault()) {
                return Err(format!("{fault} The last print is incomplete."));
            }
            self.write(session, chunk).await?;
            sent += chunk.len();
            since_rest += chunk.len();
            self.update(|s| s.progress = sent as f64 / total as f64);
            if since_rest >= REST_EVERY {
                since_rest = 0;
                sleep(self.timing.rest).await;
            } else {
                sleep(self.timing.chunk).await;
            }
        }
        if self.cancelled.load(Ordering::Relaxed) {
            for chunk in protocol::pack_frames(protocol::feed_frames(job.feed_mm)) {
                self.write(session, &chunk).await?;
            }
        }
        self.update(|s| s.phase = Phase::Finishing);
        self.wait_until_idle(session).await
    }

    async fn open(&self, slot: &mut Option<Session<C::Link>>, id: &str) -> Result<(), String> {
        let (link, mut incoming) = self.connector.open(id).await?;
        let (tx, replies) = watch::channel(Replies::default());
        let (state, changed) = (self.state.clone(), self.changed.clone());
        tokio::spawn(async move {
            let mut parser = Parser::default();
            while let Some(bytes) = incoming.recv().await {
                for message in parser.push(&bytes) {
                    match message {
                        Message::Flow { paused } => {
                            tx.send_modify(|r| r.paused = paused);
                        }
                        Message::Status(status) => {
                            tx.send_modify(|r| {
                                r.count += 1;
                                r.status = Some(status);
                            });
                            update(&state, &*changed, |s| s.status = Some(status));
                        }
                    }
                }
            }
            tx.send_modify(|r| r.closed = true);
            // During a job, print() notices and reports it.
            update(&state, &*changed, |s| {
                if s.phase == Phase::Ready {
                    s.phase = Phase::Disconnected;
                    s.status = None;
                }
            });
        });
        let session = slot.insert(Session { link, replies });
        for tries_left in (0..CONNECT_TRIES).rev() {
            match self.query(session).await {
                Ok(_) => return Ok(()),
                Err(error) if tries_left == 0 || session.replies.borrow().closed => return Err(error),
                Err(_) => {}
            }
        }
        Err(NO_ANSWER.into())
    }

    async fn drop_session(&self, slot: &mut Option<Session<C::Link>>) {
        if let Some(session) = slot.take() {
            // A dead link must not hold everything up.
            let _ = timeout(Duration::from_secs(5), session.link.close()).await;
        }
    }

    async fn write(&self, session: &Session<C::Link>, bytes: &[u8]) -> Result<(), String> {
        if session.replies.borrow().closed {
            return Err(DROPPED.into());
        }
        timeout(self.timing.write, session.link.write(bytes)).await.map_err(|_| NO_ANSWER)?
    }

    async fn query(&self, session: &mut Session<C::Link>) -> Result<Status, String> {
        let before = session.replies.borrow().count;
        self.write(session, &protocol::state_query()).await?;
        let answer = timeout(self.timing.reply, session.replies.wait_for(|r| r.count > before || r.closed)).await;
        match answer {
            Ok(Ok(r)) if !r.closed => r.status.ok_or_else(|| NO_ANSWER.into()),
            Ok(_) => Err(DROPPED.into()),
            Err(_) => Err(NO_ANSWER.into()),
        }
    }

    async fn wait_while_paused(&self, session: &mut Session<C::Link>) -> Result<(), String> {
        let resumed = timeout(self.timing.flow, session.replies.wait_for(|r| !r.paused || r.closed)).await.is_ok();
        if resumed {
            return Ok(());
        }
        let status = self.query(session).await.ok();
        Err(status.and_then(|s| s.fault()).unwrap_or("The printer stopped partway through. Check the paper, then print again.").into())
    }

    async fn wait_until_idle(&self, session: &mut Session<C::Link>) -> Result<(), String> {
        sleep(self.timing.settle).await;
        let waiting = async {
            loop {
                let status = self.query(session).await.ok();
                if session.replies.borrow().closed {
                    return Err("The printer disconnected before finishing. Check the paper before printing again.".to_string());
                }
                match status {
                    Some(s) if s.fault().is_some() => {
                        return Err(format!("{} The last print may be incomplete.", s.fault().unwrap_or_default()));
                    }
                    Some(s) if !s.printing => return Ok(()),
                    _ => sleep(self.timing.poll).await,
                }
            }
        };
        timeout(self.timing.finish, waiting)
            .await
            .unwrap_or_else(|_| Err("Everything was sent, but the printer has not confirmed it finished. Check the paper.".into()))
    }
}

fn update(state: &StdMutex<State>, changed: &(dyn Fn(&State) + Send + Sync), change: impl FnOnce(&mut State)) {
    let now = {
        let mut s = state.lock().unwrap();
        change(&mut s);
        s.clone()
    };
    changed(&now);
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::protocol::{HeatKind, frame};

    /// A printer that answers questions and records what it was sent.
    #[derive(Clone, Default)]
    struct Fake {
        rows: Arc<StdMutex<usize>>,
        opened: Arc<StdMutex<usize>>,
        /// Status byte to answer with once this many rows have arrived.
        trouble: Arc<StdMutex<Option<(usize, u8)>>>,
        /// Hang up once this many rows have arrived.
        hang_up: Arc<StdMutex<Option<usize>>>,
        silent: Arc<AtomicBool>,
    }
    struct FakeLink(Fake, StdMutex<Option<mpsc::UnboundedSender<Vec<u8>>>>);

    impl Connector for Fake {
        type Link = FakeLink;
        async fn open(&self, _: &str) -> Result<(FakeLink, mpsc::UnboundedReceiver<Vec<u8>>), String> {
            *self.opened.lock().unwrap() += 1;
            let (tx, rx) = mpsc::unbounded_channel();
            Ok((FakeLink(self.clone(), StdMutex::new(Some(tx))), rx))
        }
    }
    impl Link for FakeLink {
        async fn write(&self, bytes: &[u8]) -> Result<(), String> {
            let mut rows = self.0.rows.lock().unwrap();
            *rows += bytes.windows(3).filter(|w| *w == [0x51, 0x78, 0xa2]).count();
            let bits = self.0.trouble.lock().unwrap().filter(|(at, _)| *rows >= *at).map_or(0, |(_, bits)| bits);
            let mut tx = self.1.lock().unwrap();
            if self.0.hang_up.lock().unwrap().is_some_and(|at| *rows >= at) {
                *tx = None;
            }
            let asked = bytes.starts_with(&[0x51, 0x78, 0xa3]);
            if let Some(tx) = tx.as_ref().filter(|_| (asked || bits != 0) && !self.0.silent.load(Ordering::Relaxed)) {
                let _ = tx.send(frame(0xa3, &[bits, 0x13, 0x28]));
            }
            Ok(())
        }
        async fn close(&self) {
            *self.1.lock().unwrap() = None;
        }
    }

    fn job(rows: usize, copies: u8) -> Job {
        Job { rows: vec![1; rows * ROW_BYTES], copies, heat: vec![HeatStep { row: 0, kind: HeatKind::Text, level: 4 }], feed_mm: 5.0, back_mm: 3.0 }
    }
    fn printer(fake: &Fake) -> Printer<Fake> {
        let p = Printer::new(fake.clone(), Timing::default(), |_| {});
        p.remember("id".into(), "SC03h".into());
        p
    }

    #[tokio::test(start_paused = true)]
    async fn prints_every_row_of_every_copy_and_says_so() {
        let fake = Fake::default();
        let p = printer(&fake);
        p.print(job(100, 3)).await.unwrap();
        assert_eq!(*fake.rows.lock().unwrap(), 300);
        let s = p.state();
        assert_eq!((s.phase, s.notice.as_deref()), (Phase::Ready, Some("Printed 3 copies.")));
        p.print(job(10, 1)).await.unwrap();
        assert_eq!(*fake.opened.lock().unwrap(), 1, "the link is kept between prints");
    }

    #[tokio::test(start_paused = true)]
    async fn stops_heating_when_the_paper_runs_out() {
        let fake = Fake::default();
        *fake.trouble.lock().unwrap() = Some((40, 0x01));
        let p = printer(&fake);
        let error = p.print(job(1000, 1)).await.unwrap_err();
        assert!(error.contains("out of paper") && error.contains("incomplete"), "{error}");
        assert!(*fake.rows.lock().unwrap() < 60);
    }

    #[tokio::test(start_paused = true)]
    async fn reports_a_dropped_link_and_reopens_it_next_time() {
        let fake = Fake::default();
        *fake.hang_up.lock().unwrap() = Some(30);
        let p = printer(&fake);
        assert!(p.print(job(500, 1)).await.unwrap_err().contains("disconnected"));
        assert_eq!(p.state().phase, Phase::Disconnected);
        *fake.hang_up.lock().unwrap() = None;
        p.print(job(5, 1)).await.unwrap();
        assert_eq!(*fake.opened.lock().unwrap(), 2);
    }

    #[tokio::test(start_paused = true)]
    async fn gives_up_on_a_printer_that_never_answers() {
        let fake = Fake::default();
        fake.silent.store(true, Ordering::Relaxed);
        let p = printer(&fake);
        assert!(p.connect("id".into(), "SC03h".into()).await.unwrap_err().contains("not answering"));
        assert_eq!(*fake.rows.lock().unwrap(), 0);
        assert_eq!(p.state().phase, Phase::Disconnected);
    }

    #[tokio::test(start_paused = true)]
    async fn can_be_stopped_partway() {
        let fake = Fake::default();
        let p = Arc::new(printer(&fake));
        let running = tokio::spawn({ let p = p.clone(); async move { p.print(job(3000, 1)).await } });
        sleep(Duration::from_secs(5)).await;
        assert!(p.busy());
        assert!(p.print(job(1, 1)).await.is_err(), "one job at a time");
        p.cancel();
        running.await.unwrap().unwrap();
        assert_eq!(p.state().notice.as_deref(), Some("Print stopped."));
        assert!(*fake.rows.lock().unwrap() < 3000);
    }
}
