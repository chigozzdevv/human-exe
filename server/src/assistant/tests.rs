use super::*;

pub(super) fn provider() -> Provider {
    let atlas = json!({
        "events":{
            "drink":{"name":"Drink","category":"Drinks","route":"oral","minutes":480,"aliases":["beverage"],
                "runs":[{"path":0,"signals":{"a":"Blood","b":"Tissue"}}]},
            "walk":{"name":"Walk","category":"Activities","route":"activity","aliases":[],"runs":[
                {"path":1,"name":"Slow","signals":{"a":"Pace"}},
                {"path":2,"name":"Brisk","signals":{"v":"Velocity"}}]}
        },
        "routes":[
            {"focus":["brain","blood"],"chapters":["gut","blood","brain","binding"]},
            {"focus":["lungs"],"chapters":["lungs"]},
            {"focus":["muscle"],"chapters":["muscle","lungs"]}
        ],
        "anatomy":{"heart":"Heart"}
    });
    let catalog = serde_json::from_value(json!({
        "male":atlas, "female":atlas, "operations":{
            "start":"Start","anatomy":"Go to a structure","inspect":"Inspect a site",
            "follow":"Follow to a site", "replay":"Replay a site","signal":"Select measurement",
            "seek":"Go to a time","location":"Report location","single":"Inspect a molecule",
            "replayMolecular":"Replay the current interaction","count":"Report a count","pause":"Pause"
        }
    })).unwrap();
    Provider::new("test".into(), "fixture".into(), catalog, 300).unwrap()
}

fn request(prompt: &str) -> Request {
    serde_json::from_value(json!({"body":"female","prompt":prompt,"view":"heart"})).unwrap()
}

fn playing() -> Request {
    let mut req = request("Take me back to the last contact");
    req.previous = vec!["start".into(), "inspect".into()];
    req.scene = Some(serde_json::from_value(json!({
        "event":"drink","selection":0,"time":0.5,"unit":"minutes","start":0,"end":480,"rate":1,
        "view":"blood","signal":"a","labels":{"a1":"Vessel","a2":"Protein"},
        "operations":["inspect","follow","replay","seek","signal","location","count","single","replayMolecular"],
        "signals":{"a":"Blood","b":"Tissue"},"samples":{"vessel":"Left vessel"},
        "specimens":{"ligand":"Bound ligand"},"tissues":["brain"],"species":["parent"],
        "chapters":["blood","brain","binding"],"structures":{"P1":"a2"},"details":{"a2":"Chain A"}
    })).unwrap());
    req
}

fn response(input: &Value) -> Value {
    json!({"choices":[{"message":{"tool_calls":[{
        "type":"function", "function":{"name":"direct", "arguments":input.to_string()}
    }]}}]})
}

fn decoded(p: &Provider, r: &Request, input: &Value) -> Option<Value> {
    decision::decode(&response(input), r, p.catalog.atlas(r.body))
}

#[test]
fn all_event_names_are_available_once() {
    let catalog = event_catalog().unwrap();
    let mut ids = std::collections::HashSet::new();
    for row in &catalog {
        let id = row[0].as_str().unwrap();
        assert!(!id.is_empty() && ids.insert(id));
        assert!(!row[1].as_str().unwrap().trim().is_empty());
    }
    assert_eq!(ids.len(), 117);
}

#[test]
fn tool_choices_are_limited_to_the_current_context() {
    let p = provider();
    let home = p.payload(&request("Let me see")).unwrap();
    let options = "/tools/0/function/parameters/properties/op/enum";
    let menu = home.pointer(options).unwrap().as_array().unwrap();
    assert!(menu.contains(&json!("start")) && menu.contains(&json!("correct")));
    assert!(!menu.contains(&json!("follow")));
    let scene = p.payload(&playing()).unwrap();
    let menu = scene.pointer(options).unwrap().as_array().unwrap();
    assert!(menu.contains(&json!("follow")) && !menu.contains(&json!("pause")));
    let context: Value =
        serde_json::from_str(scene["messages"][1]["content"].as_str().unwrap()).unwrap();
    assert_eq!(context["scene"]["structures"]["P1"], "a2");
    assert_eq!(context["scene"]["details"]["a2"], "Chain A");
    assert_eq!(context["previous"], json!(["start", "inspect"]));
    let system = scene["messages"][0]["content"].as_str().unwrap();
    assert!(system.contains("drink: Drink") && system.contains("walk: Walk"));
    assert!(!system.contains("Take me back"));
}

#[test]
fn a_start_must_fit_the_selected_preparation() {
    let p = provider();
    let req = request("Walk briskly and focus on muscle");
    for input in [
        json!({"op":"start","event":"walk","selection":1,"focus":"muscle","signal":"v"}),
        json!({"op":"start","event":"drink","focus":"brain","seconds":30,"minutes":480,"from":"gut","target":"blood","rate":0.5}),
        json!({"op":"anatomy","target":"heart"}),
    ] {
        assert_eq!(decoded(&p, &req, &input), Some(json!({"intent":input})));
    }
    for input in [
        json!({"op":"start","event":"walk","selection":-1}),
        json!({"op":"start","event":"walk","signal":"v"}),
        json!({"op":"start","event":"walk","selection":1,"signal":"a"}),
        json!({"op":"start","event":"drink","dose":400}),
        json!({"op":"start","event":"drink","route":"custom"}),
        json!({"op":"start","event":"walk","from":"lungs"}),
        json!({"op":"anatomy","target":"not-a-structure"}),
        json!({"op":"replay","target":"brain"}),
    ] {
        assert!(decoded(&p, &req, &input).is_none(), "{input}");
    }
    for input in [
        json!({"op":"start","event":"walk","selection":2}),
        json!({"op":"start","event":"walk","focus":"muscle"}),
        json!({"op":"start","event":"walk","minutes":60}),
        json!({"op":"start","event":"invented"}),
    ] {
        assert!(
            decoded(&p, &req, &input).unwrap()["issues"].is_array(),
            "{input}"
        );
    }
}

#[test]
fn playback_is_bound_to_disclosed_ids_and_parameters() {
    let p = provider();
    let r = playing();
    for input in [
        json!({"op":"inspect","target":"a2","signal":"b"}),
        json!({"op":"follow","from":"blood","target":"brain","through":true,"rate":0.5}),
        json!({"op":"replay","target":"binding","rate":2}),
        json!({"op":"replayMolecular","rate":0.5}),
        json!({"op":"location","target":"brain","species":"parent"}),
        json!({"op":"single","target":"ligand"}),
        json!({"op":"count","target":"vessel","local":true}),
        json!({"op":"seek","unit":"minutes","amount":2.25}),
    ] {
        assert_eq!(decoded(&p, &r, &input), Some(json!({"intent":input})));
    }
    for input in [
        json!({"op":"inspect","target":"a3"}),
        json!({"op":"inspect","target":"a2","signal":"c"}),
        json!({"op":"follow","from":"brain"}),
        json!({"op":"follow","from":"gut","target":"brain"}),
        json!({"op":"replay","target":"gut"}),
        json!({"op":"pause"}),
        json!({"op":"location","species":"other"}),
        json!({"op":"count","target":"absent"}),
        json!({"op":"signal","target":"c"}),
        json!({"op":"seek","unit":"days","amount":-2}),
        json!({"op":"inspect","target":"a1","code":"extra"}),
        json!({"op":"single","target":5}),
    ] {
        assert!(decoded(&p, &r, &input).is_none(), "{input}");
    }
}

#[test]
fn corrections_keep_only_exact_non_overlapping_text_and_valid_options() {
    let p = provider();
    let r = request("☕ Tea in 3 seconds, then Tea");
    let first = json!({"text":"Tea","kind":"event","categories":["Drinks"],"options":["walk","drink","missing","drink"]});
    let input = json!({"op":"correct","issues":[first,first]});
    let output = decoded(&p, &r, &input).unwrap();
    assert_eq!(output["issues"][0]["options"], json!(["drink"]));
    assert_eq!(output["issues"][1]["text"], "Tea");
    for issues in [
        json!([]),
        json!([first, first, first]),
        json!([{"text":"tea","kind":"event","options":[]}]),
        json!([first,{"text":"Tea in","kind":"event","options":[]}]),
        json!([{"text":"Tea","kind":"script","options":[]}]),
    ] {
        assert!(decoded(&p, &r, &json!({"op":"correct","issues":issues})).is_none());
    }
    let invalid =
        json!({"op":"start","event":"drink","seconds":3,"quotes":{"seconds":"3 seconds"}});
    assert_eq!(
        decoded(&p, &r, &invalid).unwrap(),
        json!({"issues":[
            {"text":"3 seconds","kind":"seconds","options":[],"event":"drink"}
        ]})
    );
}

#[test]
fn corrections_require_real_categories_and_keep_settings_independent() {
    let p = provider();
    let r = request("Tea in five seconds");
    for categories in [json!(["Drinks"]), json!(["missing"]), json!([])] {
        let input = json!({"op":"correct","issues":[
            {"text":"Tea","kind":"event","categories":categories,"options":["walk","drink"]},
            {"text":"five seconds","kind":"seconds","options":[]}
        ]});
        let result = decoded(&p, &r, &input).unwrap();
        let expected = if categories == json!(["Drinks"]) {
            json!(["drink"])
        } else {
            json!([])
        };
        assert_eq!(result["issues"][0]["options"], expected);
        assert_eq!(result["issues"][1]["kind"], "seconds");
    }
}

#[test]
fn combination_choices_keep_only_the_requested_phrases() {
    let p = provider();
    let r = request("What if I walk and have a drink?");
    let mut input = json!({"op":"correct","issues":[{
        "kind":"combination","text":"walk and have a drink",
        "options":["walk","unknown","drink"],"phrases":["walk","other","have a drink"]
    }]});
    let result = decoded(&p, &r, &input).unwrap();
    assert_eq!(result["issues"][0]["options"], json!(["walk", "drink"]));
    assert_eq!(
        result["issues"][0]["phrases"],
        json!(["walk", "have a drink"])
    );
    input["issues"][0]["phrases"][0] = json!("unquoted content");
    assert!(decoded(&p, &r, &input).is_none());
}

#[test]
fn corrections_are_scoped_to_the_invalid_setting_or_quoted_chapter() {
    let p = provider();
    let req = request("Walk for two days");
    let missing = decoded(
        &p,
        &req,
        &json!({"op":"start","event":"walk","minutes":2880}),
    )
    .unwrap();
    assert_eq!(missing["issues"][0]["editOnly"], true);
    let output = decoded(
        &p,
        &req,
        &json!({
            "op":"start","event":"walk","minutes":2880,"quotes":{"minutes":"two days"}
        }),
    )
    .unwrap();
    assert_eq!(
        output["issues"][0],
        json!({"text":"two days","kind":"minutes","event":"walk","options":[]})
    );
    let mut r = playing();
    r.prompt = "Follow to the elbow".into();
    let input = json!({"op":"follow","target":"outside","quotes":{"target":"elbow"}});
    assert_eq!(
        decoded(&p, &r, &input).unwrap()["issues"][0],
        json!({"text":"elbow","kind":"chapter","options":[]})
    );
    assert!(
        decoded(
            &p,
            &r,
            &json!({"op":"inspect","target":"outside","quotes":{"target":"finger"}})
        )
        .is_none()
    );
}

#[test]
fn passage_uses_only_explainable_pairs() {
    let p = provider();
    let mut r = playing();
    r.scene.as_mut().unwrap().operations.push("passage".into());
    r.scene
        .as_mut()
        .unwrap()
        .passages
        .insert("brain".into(), vec!["blood".into()]);
    let good = json!({"op":"passage","target":"brain","from":"blood"});
    assert_eq!(decoded(&p, &r, &good).unwrap()["intent"], good);
    for input in [
        json!({"op":"passage","target":"blood"}),
        json!({"op":"passage","target":"brain","from":"binding"}),
    ] {
        assert!(decoded(&p, &r, &input).is_none());
    }
}

#[test]
fn prose_malformed_data_and_multiple_calls_cannot_control_the_player() {
    let p = provider();
    let r = playing();
    let decode = |answer: &Value| decision::decode(answer, &r, p.catalog.atlas(r.body));
    let mut data = response(&json!({"op":"follow"}));
    let calls = data["choices"][0]["message"]["tool_calls"]
        .as_array_mut()
        .unwrap();
    calls.push(calls[0].clone());
    assert!(decode(&data).is_none());
    assert!(decode(&json!({"choices":[{"message":{"content":"play"}}]})).is_none());
    for (key, value) in [("name", json!("other")), ("arguments", json!("{"))] {
        let mut invalid = response(&json!({"op":"follow"}));
        invalid["choices"][0]["message"]["tool_calls"][0]["function"][key] = value;
        assert!(decode(&invalid).is_none());
    }
}

#[test]
fn invalid_requests_never_reach_inference() {
    let p = provider();
    for r in [request("  "), request(&"a".repeat(481))] {
        assert_eq!(p.payload(&r).unwrap_err(), StatusCode::BAD_REQUEST);
    }
    let mut r = playing();
    r.scene.as_mut().unwrap().operations.push("start".into());
    assert!(p.payload(&r).is_err());
    let mut r = playing();
    r.scene.as_mut().unwrap().chapters.push("outside".into());
    assert!(p.payload(&r).is_err());
    let mut r = playing();
    r.scene.as_mut().unwrap().signal = "unknown".into();
    assert!(p.payload(&r).is_err());
}

#[tokio::test]
async fn boundless_contract() {
    use axum::{Router, http::HeaderMap, routing::post};
    let api = Router::new().route(
        "/v1/chat/completions",
        post(|headers: HeaderMap, Json(body): Json<Value>| async move {
            assert_eq!(headers["authorization"], "Bearer test");
            assert_eq!(body["tool_choice"]["function"]["name"], "direct");
            assert_eq!(body["tools"][0]["function"]["name"], "direct");
            assert_eq!(body["model"], "fixture");
            Json(response(&json!({"op":"start","event":"drink"})))
        }),
    );
    let socket = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!(
        "http://{}/v1/chat/completions",
        socket.local_addr().unwrap()
    );
    let task = tokio::spawn(async move { axum::serve(socket, api).await.unwrap() });
    let mut p = provider();
    p.requests = HourlyBudget::new(1);
    let r = request("Let me see a drink");
    let body = p.payload(&r).unwrap();
    let permits = p.available.acquire_many(4).await.unwrap();
    assert_eq!(
        p.infer(&url, body.clone()).await.unwrap_err(),
        StatusCode::TOO_MANY_REQUESTS
    );
    drop(permits);
    let result = p.infer(&url, body).await.unwrap();
    assert_eq!(
        decision::decode(&result, &r, p.catalog.atlas(r.body)).unwrap()["intent"]["event"],
        "drink"
    );
    assert_eq!(
        p.infer(&url, p.payload(&r).unwrap()).await.unwrap_err(),
        StatusCode::TOO_MANY_REQUESTS
    );
    task.abort();
}
