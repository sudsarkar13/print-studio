/** Collects the chosen Phosphor Icons (MIT) into src/print/graphics.data.json. Run: node scripts/build-graphics.mjs */
import { readFileSync, writeFileSync } from 'node:fs';
import { icons } from '@phosphor-icons/core';

const GROUPS = {
  'Nature and plants': 'acorn cactus campfire clover drop drop-half drop-simple feather fire fire-simple flame flower flower-lotus flower-tulip grains island leaf mountains park path plant potted-plant tree tree-evergreen tree-palm waves farm barn windmill picnic-table tent tipi footprints',
  'Animals': 'bird bug bug-beetle butterfly cat cow dog fish fish-simple horse paw-print rabbit shrimp bone egg egg-crack',
  'Science and biology': 'atom brain dna flask microscope test-tube virus eyedropper biohazard radioactive nuclear-plant magnet magnet-straight planet rocket rocket-launch lightbulb lightbulb-filament eye ear tooth heartbeat pulse funnel thermometer solar-panel robot circuitry cpu graph wave-sine wave-triangle wave-square wave-sawtooth battery-full plug lightning binoculars globe-stand alien drone',
  'Health': 'ambulance asclepius bandaids first-aid first-aid-kit hospital pill prescription stethoscope syringe thermometer-hot thermometer-cold wheelchair face-mask hand-soap spray-bottle lifebuoy eyeglasses bed barbell',
  'School and office': 'backpack book book-bookmark book-open book-open-text books bookmark bookmark-simple calculator certificate chalkboard chalkboard-teacher clipboard clipboard-text compass-tool exam graduation-cap highlighter lectern notebook notepad note-pencil paperclip pen pen-nib pencil pencil-ruler pencil-simple presentation-chart push-pin ruler scissors scroll student archive briefcase calendar calendar-check folder folder-open newspaper printer signature stamp trash tray chart-bar chart-line-up chart-pie-slice',
  'Food and drink': 'avocado bowl-food bowl-steam bread cake carrot champagne cheers cheese chef-hat cherries coffee coffee-bean cookie cooking-pot fork-knife hamburger ice-cream jar jar-label knife martini onigiri orange orange-slice oven pepper pint-glass pizza popcorn popsicle tea-bag wine beer-bottle beer-stein brandy',
  'Shopping and business': 'storefront shopping-bag shopping-bag-open shopping-cart basket tag tag-chevron tag-simple percent barcode receipt cash-register coins coin credit-card wallet money currency-inr currency-dollar currency-eur currency-gbp piggy-bank bank handshake tip-jar ticket scales vault handbag tote seal-percent',
  'Parcels and warnings': 'package truck truck-trailer shipping-container arrow-fat-up wine umbrella snowflake recycle warning warning-circle warning-octagon warning-diamond prohibit fire-extinguisher hand-palm trolley warehouse lock lock-open key shield-check shield-star shield-warning cigarette-slash skull siren barricade traffic-cone bomb',
  'Celebrations': 'gift balloon confetti cake crown crown-simple trophy medal medal-military ranking disco-ball sparkle magic-wand mask-happy mask-sad ghost music-notes flag-pennant star-four shooting-star hands-clapping champagne pinwheel treasure-chest flag-checkered',
  'Love and faces': 'heart heart-half heart-break heart-straight hand-heart smiley smiley-wink smiley-sad smiley-angry smiley-meh smiley-nervous smiley-melting smiley-sticker smiley-x-eyes smiley-blank thumbs-up thumbs-down peace hand-peace hand-waving hand-fist hands-praying hand-pointing chat-circle-text quotes baby users-three',
  'Weather and sky': 'sun sun-dim sun-horizon moon moon-stars cloud cloud-sun cloud-moon cloud-rain cloud-snow cloud-lightning cloud-fog wind tornado hurricane rainbow rainbow-cloud meteor thermometer-simple star star-half',
  'Travel and places': 'airplane airplane-tilt airplane-takeoff anchor bicycle boat sailboat bus car car-profile compass compass-rose globe globe-hemisphere-east globe-hemisphere-west house house-line building buildings church mosque synagogue castle-turret lighthouse map-pin map-trifold motorcycle moped parachute police-car road-horizon scooter signpost suitcase suitcase-rolling taxi train tram van tractor bridge factory gas-pump traffic-signal city steering-wheel cable-car',
  'Sport and games': 'baseball basketball beach-ball bowling-ball boxing-glove cricket football golf hockey ping-pong racquet soccer-ball tennis-ball volleyball court-basketball swimming-pool person-simple-run person-simple-bike person-simple-swim person-simple-hike person-simple-ski person-simple-tai-chi person-simple-throw game-controller joystick dice-one dice-three dice-five dice-six puzzle-piece spade club diamond lego poker-chip target sword strategy',
  'Home and clothes': 'armchair bathtub chair couch desk door dresser fan lamp lamp-pendant hair-dryer shower toilet washing-machine television clock alarm hourglass watch bell call-bell broom t-shirt dress pants hoodie sneaker high-heel boot sock belt baseball-cap cowboy-hat beanie sunglasses coat-hanger yarn needle',
  'Tools and making': 'hammer wrench screwdriver pipe-wrench axe shovel toolbox gear gear-six nut ladder paint-brush paint-brush-household paint-roller paint-bucket palette hard-hat bulldozer crane flashlight engine tire gas-can wall swatches',
  'Music and media': 'camera film-slate film-reel video-camera headphones microphone microphone-stage music-note guitar piano-keys metronome radio cassette-tape vinyl-record speaker-hifi speaker-high megaphone image monitor-play play pause record',
  'Technology': 'desktop laptop device-mobile device-tablet mouse keyboard hard-drive wifi-high bluetooth broadcast fingerprint usb qr-code envelope envelope-open phone mailbox at link globe-simple code terminal-window database virtual-reality',
  'Symbols and faith': 'yin-yang star-and-crescent star-of-david cross pentagram infinity pi sigma asterisk hash spiral gender-female gender-male check check-circle x x-circle plus-circle question info seal seal-check number-circle-one number-circle-two number-circle-three number-circle-four number-circle-five',
  'Arrows': 'arrow-up arrow-down arrow-left arrow-right arrow-up-right arrow-fat-down arrow-fat-left arrow-fat-right arrow-fat-line-up arrow-circle-up arrow-circle-down arrow-circle-left arrow-circle-right arrow-square-out arrow-u-up-left arrow-bend-up-right arrows-clockwise arrows-out arrows-left-right caret-double-right hand-arrow-down navigation-arrow',
};
const NAMES = {
  'dna': 'DNA', 'cpu': 'CPU chip', 'usb': 'USB', 'qr-code': 'QR code', 'wifi-high': 'Wi-Fi', 'currency-inr': 'Rupee', 't-shirt': 'T-shirt', 'x-circle': 'Cross in circle',
  'storefront': 'Shop', 'tag': 'Price tag', 'percent': 'Discount', 'hand-heart': 'Made with care', 'package': 'Parcel', 'truck': 'Delivery', 'wine': 'Fragile glass',
  'arrow-fat-up': 'This way up', 'umbrella': 'Keep dry', 'snowflake': 'Keep frozen', 'flower-lotus': 'Lotus', 'flower-tulip': 'Tulip', 'paw-print': 'Paw', 'fish-simple': 'Small fish',
  'x': 'Cross mark', 'at': 'At sign', 'boot': 'Boot', 'person-simple-run': 'Running', 'person-simple-bike': 'Cycling', 'person-simple-swim': 'Swimming', 'person-simple-hike': 'Hiking',
  'person-simple-ski': 'Skiing', 'person-simple-tai-chi': 'Tai chi', 'person-simple-throw': 'Throwing', 'currency-dollar': 'Dollar', 'currency-eur': 'Euro', 'currency-gbp': 'Pound',
  'hand-palm': 'Stop hand', 'asclepius': 'Medical staff', 'pulse': 'Pulse line', 'grains': 'Wheat', 'eye': 'Eye', 'ear': 'Ear', 'fallout-shelter': 'Shelter',
};
const tags = new Map(icons.map((i) => [i.name, i.tags.filter((t) => !t.startsWith('*'))]));
const seen = new Set();
const out = [];
const missing = [];
for (const [category, list] of Object.entries(GROUPS)) {
  for (const id of list.split(' ')) {
    // A drawing listed in two groups is kept in the first.
    if (seen.has(id)) continue;
    if (!tags.has(id)) { missing.push(id); continue; }
    seen.add(id);
    const svg = readFileSync(`node_modules/@phosphor-icons/core/assets/fill/${id}-fill.svg`, 'utf8');
    const path = [...svg.matchAll(/ d="([^"]+)"/g)].map((m) => m[1]).join(' ');
    const words = id.replace(/-simple|-(fill)$/g, '').replace(/-/g, ' ');
    const name = NAMES[id] ?? (id.endsWith('-simple') ? `${words}, simple` : id.replace(/-/g, ' '));
    out.push({ id, name: name[0].toUpperCase() + name.slice(1), category, tags: tags.get(id).join(' '), path });
  }
}
writeFileSync('src/print/graphics.data.json', JSON.stringify(out));
console.log(out.length, 'graphics', missing.length ? `missing: ${missing.join(' ')}` : '');
