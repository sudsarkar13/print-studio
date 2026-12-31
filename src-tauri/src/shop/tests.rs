//! Runs against real PostgreSQL. One test, because a process can open only one database.

use super::*;

async fn ok(shop: &Shop, action: &str, data: Value) -> Value {
    shop.act(action, data).await.unwrap_or_else(|e| panic!("{action}: {e}"))
}
async fn refused(shop: &Shop, action: &str, data: Value) -> String {
    shop.act(action, data).await.expect_err("should be refused")
}
fn sale(request: u32, total: i64, items: Value) -> Value {
    json!({ "request": format!("00000000-0000-0000-0000-{request:012}"), "items": items, "currency": "INR", "total": total, "payment": "Cash" })
}
async fn stock(shop: &Shop, name: &str) -> Value {
    let all = ok(shop, "products", json!({})).await;
    all.as_array().unwrap().iter().find(|p| p["name"] == name).unwrap()["stock"].clone()
}

#[tokio::test]
async fn a_day_at_the_shop() {
    // Left in place afterwards: PostgreSQL still writes to it while the program ends.
    let dir = if cfg!(windows) {
        // Where the app keeps it. PostgreSQL gives up administrator rights before it makes a
        // database, so a folder only administrators may change would not do.
        PathBuf::from(std::env::var_os("LOCALAPPDATA").expect("LOCALAPPDATA")).join("app.printstudio.test")
    } else {
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("target/shop-test")
    };
    let _ = std::fs::remove_dir_all(&dir);
    let shop = Shop::new(dir);

    // Products
    let tea = ok(&shop, "save_product", json!({ "name": "  Masala   chai ", "price": 2000, "stock": "10", "code": "TEA" })).await;
    assert_eq!((&tea["name"], &tea["stock"]), (&json!("Masala chai"), &json!("10")));
    let rice = ok(&shop, "save_product", json!({ "name": "Rice, per kg", "price": 12050, "stock": "5.5" })).await;
    let wrap = ok(&shop, "save_product", json!({ "name": "Gift wrap", "price": 500, "stock": "" })).await;
    assert!(refused(&shop, "save_product", json!({ "name": "masala CHAI", "price": 1 })).await.contains("already have"));
    assert!(refused(&shop, "save_product", json!({ "name": "Other", "price": 1, "code": "TEA" })).await.contains("another product"));
    assert!(refused(&shop, "save_product", json!({ "name": " ", "price": 1 })).await.contains("a name"));

    // A sale with weights, a discount and tax on top: 2 x 20.00 + 1.25 x 120.50 + 5.00 = 195.63
    let items = json!([
        { "productId": tea["id"], "name": "Masala chai", "quantity": "2", "price": 2000 },
        { "productId": rice["id"], "name": "Rice, per kg", "quantity": "1.25", "price": 12050 },
        { "productId": wrap["id"], "name": "Gift wrap", "quantity": "1", "price": 500 },
    ]);
    let mut first = sale(1, 19648, items);
    first["discount"] = json!(850);
    first["taxRate"] = json!(500);
    first["taxName"] = json!("GST");
    // 19563 - 850 = 18713, plus 5% = 936 (935.65 rounded)
    first["total"] = json!(19649);
    let s = ok(&shop, "sell", first.clone()).await;
    assert_eq!((&s["number"], &s["subtotal"], &s["tax"], &s["total"]), (&json!(1), &json!(19563), &json!(936), &json!(19649)));
    assert_eq!([stock(&shop, "Masala chai").await, stock(&shop, "Rice, per kg").await, stock(&shop, "Gift wrap").await], [json!("8"), json!("4.25"), Value::Null]);

    // Pressing the button twice records one sale.
    assert_eq!(ok(&shop, "sell", first).await["number"], 1);
    assert_eq!(stock(&shop, "Masala chai").await, "8");

    // Refused sales leave nothing behind, and do not use up a number.
    let one = |q: &str| json!([{ "productId": tea["id"], "name": "Masala chai", "quantity": q, "price": 2000 }]);
    assert!(refused(&shop, "sell", sale(2, 1999, one("1"))).await.contains("total changed"));
    assert!(refused(&shop, "sell", sale(2, 0, json!([]))).await.contains("Add something"));
    assert!(refused(&shop, "sell", sale(2, 0, one("0"))).await.contains("more than zero"));
    assert_eq!(stock(&shop, "Masala chai").await, "8");

    // Selling more than was counted still records the sale.
    let big = ok(&shop, "sell", sale(3, 18000, one("9"))).await;
    assert_eq!((&big["number"], stock(&shop, "Masala chai").await), (&json!(2), json!("-1")));

    // Editing a price while a sale went through must not undo the stock change.
    let edit = json!({ "id": tea["id"], "name": "Masala chai", "price": 2500, "code": "TEA", "stock": "8", "stockWas": "8" });
    assert_eq!(ok(&shop, "save_product", edit).await["stock"], "-1");

    // Cancelling puts stock back, once.
    ok(&shop, "cancel_sale", json!({ "id": big["id"] })).await;
    assert_eq!(stock(&shop, "Masala chai").await, "8");
    assert!(refused(&shop, "cancel_sale", json!({ "id": big["id"] })).await.contains("already cancelled"));

    // The day's figures leave cancelled sales out but still list them.
    let day = json!({ "from": "2020-01-01", "to": "2100-01-01", "timeZone": "Asia/Kolkata" });
    let report = ok(&shop, "sales", day.clone()).await;
    assert_eq!((&report["count"], &report["totals"][0]["total"]), (&json!(1), &json!(19649)));
    assert_eq!(report["sales"].as_array().unwrap().len(), 2);
    assert_eq!(report["products"][0]["name"], "Rice, per kg");
    let old = ok(&shop, "sales", json!({ "from": "2020-01-01", "to": "2020-01-02", "timeZone": "Asia/Kolkata" })).await;
    assert_eq!((&old["count"], &old["sales"]), (&json!(0), &json!([])));

    // A removed product leaves its sales alone and frees its name and code.
    ok(&shop, "remove_products", json!({ "ids": [tea["id"]] })).await;
    ok(&shop, "save_product", json!({ "name": "Masala chai", "price": 100, "code": "TEA", "stock": "" })).await;
    assert_eq!(ok(&shop, "sales", day.clone()).await["sales"][1]["lines"][0]["name"], "Masala chai");

    // The Records tables: search, filter, sort and page.
    let look = |table: &str, more: Value| {
        let mut q = json!({ "table": table, "sort": "name", "limit": 50, "offset": 0 });
        q.as_object_mut().unwrap().extend(more.as_object().unwrap().clone());
        q
    };
    let names = |r: &Value| r["rows"].as_array().unwrap().iter().map(|p| p["name"].as_str().unwrap().to_string()).collect::<Vec<_>>();
    let all = ok(&shop, "records", look("products", json!({}))).await;
    assert_eq!(names(&all), ["Gift wrap", "Masala chai", "Rice, per kg"]);
    assert_eq!(names(&ok(&shop, "records", look("products", json!({ "sort": "price", "down": true, "limit": 1, "offset": 1 }))).await), ["Gift wrap"]);
    assert_eq!(names(&ok(&shop, "records", look("products", json!({ "find": "RICE", "stock": "in" }))).await), ["Rice, per kg"]);
    assert_eq!(names(&ok(&shop, "records", look("products", json!({ "sort": "stock", "down": true }))).await)[0], "Rice, per kg", "uncounted stock comes last");
    let sales = ok(&shop, "records", look("sales", json!({ "sort": "number", "find": "gift" }))).await;
    assert_eq!((&sales["count"], &sales["rows"][0]["number"], &sales["totals"][0]["total"]), (&json!(1), &json!(1), &json!(19649)));
    let items = ok(&shop, "records", look("items", json!({ "sort": "total", "down": true }))).await;
    assert_eq!((&items["count"], &items["totals"][0]["total"]), (&json!(4), &json!(19563)), "a cancelled sale is listed but not added up");
    let counted = ok(&shop, "records", look("stock", json!({ "sort": "at", "reason": "counted" }))).await;
    assert_eq!(counted["count"], 2);
    assert_eq!(ok(&shop, "records", look("sales", json!({ "from": "2020-01-01", "to": "2020-01-02", "timeZone": "Asia/Kolkata" }))).await["count"], 0);

    // Typing in one cell changes only that.
    let changed = ok(&shop, "change_product", json!({ "id": rice["id"], "category": "Grains" })).await;
    assert_eq!((&changed["category"], &changed["price"], &changed["stock"]), (&json!("Grains"), &json!(12050), &json!("4.25")));
    ok(&shop, "change_product", json!({ "id": rice["id"], "stock": "6", "stockWas": "4.25" })).await;
    assert_eq!(stock(&shop, "Rice, per kg").await, "6");
    assert!(refused(&shop, "change_product", json!({ "id": rice["id"], "name": "gift WRAP" })).await.contains("already have"));
    let paid = ok(&shop, "change_sale", json!({ "id": s["id"], "payment": "UPI" })).await;
    assert_eq!((&paid["payment"], &paid["customer"], &paid["total"]), (&json!("UPI"), &json!(""), &json!(19649)));

    // Removed products can come back, unless their name is in use again.
    assert!(refused(&shop, "put_back_products", json!({ "ids": [tea["id"]] })).await.contains("same name"));
    ok(&shop, "remove_products", json!({ "ids": [wrap["id"]] })).await;
    assert_eq!(names(&ok(&shop, "records", look("products", json!({ "status": "removed" }))).await), ["Gift wrap", "Masala chai"]);
    ok(&shop, "put_back_products", json!({ "ids": [wrap["id"]] })).await;

    // Removing a sale cancels it first. Its number is not used again.
    let gone = ok(&shop, "sell", sale(6, 1000, json!([{ "productId": wrap["id"], "name": "Gift wrap", "quantity": "2", "price": 500 }, ]))).await;
    let rice_sale = ok(&shop, "sell", sale(7, 12050, json!([{ "productId": rice["id"], "name": "Rice, per kg", "quantity": "1", "price": 12050 }]))).await;
    ok(&shop, "remove_sales", json!({ "ids": [gone["id"], rice_sale["id"], big["id"]] })).await;
    assert_eq!(stock(&shop, "Rice, per kg").await, "6");
    let report = ok(&shop, "sales", day.clone()).await;
    assert_eq!((&report["count"], report["sales"].as_array().unwrap().len()), (&json!(1), 1));
    assert_eq!(ok(&shop, "records", look("sales", json!({ "sort": "number", "status": "removed" }))).await["count"], 3);
    ok(&shop, "put_back_sales", json!({ "ids": [big["id"]] })).await;
    assert_eq!(ok(&shop, "sales", day.clone()).await["sales"].as_array().unwrap().len(), 2);

    // Only listed actions reach the database, and values are never run as SQL.
    assert!(shop.act("import", json!({})).await.is_err());
    ok(&shop, "save_product", json!({ "name": "'); drop table shop.sale; --", "price": 1 })).await;

    // Backup, change, restore.
    let file = shop.back_up(true).await.unwrap().unwrap();
    assert!(shop.back_up(false).await.unwrap().is_none(), "once a day is enough");
    let before = ok(&shop, "sales", day.clone()).await;
    ok(&shop, "sell", sale(4, 700, json!([{ "name": "Pen", "quantity": "1", "price": 700 }]))).await;
    assert!(shop.restore("{\"app\":\"x\"}").await.unwrap_err().contains("not a Print Studio backup"));
    assert_eq!(ok(&shop, "sales", day.clone()).await["count"], 2, "a bad file changes nothing");
    shop.restore(&std::fs::read_to_string(&file).unwrap()).await.unwrap();
    assert_eq!(ok(&shop, "sales", day.clone()).await, before);
    let next = ok(&shop, "sell", sale(5, 700, json!([{ "name": "Pen", "quantity": "1", "price": 700 }]))).await;
    assert_eq!(next["number"], 5);

    // A copy opens to PostgreSQL tools while the shop keeps working.
    let address = shop.open_copy().await.unwrap();
    assert!(address.starts_with("postgres") && address.contains("127.0.0.1"), "{address}");
    ok(&shop, "products", json!({})).await;

    // Starting again finds the same records and does not repeat the table changes.
    prepare(shop.store().await.unwrap()).await.map_err(Failure::explain).unwrap();
    assert_eq!(ok(&shop, "sales", day).await["count"], 2);
    shop.close().await;
}
