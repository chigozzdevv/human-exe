use serde_json::Value;
use std::{collections::BTreeMap, env, fs, path::PathBuf};

fn read(name: &str) -> Value {
    let path = format!("../data/parameters/{name}.json");
    println!("cargo:rerun-if-changed={path}");
    serde_json::from_slice(&fs::read(path).unwrap()).unwrap()
}

fn emit(key: &str, edges: &[Value], network: &Value, geometry: [Vec<f64>; 2]) -> String {
    let mut total = BTreeMap::new();
    let mut balance = BTreeMap::new();
    for e in edges {
        let q = e["flow"].as_i64().unwrap();
        assert!(q > 0 && e["from"] != e["to"]);
        *total.entry(e["pool"].as_str().unwrap()).or_insert(0_i64) += q;
        *balance.entry(e["from"].as_str().unwrap()).or_insert(0_i64) -= q;
        *balance.entry(e["to"].as_str().unwrap()).or_insert(0_i64) += q;
    }
    assert!(
        balance.values().all(|v| *v == 0),
        "Unbalanced circulation {balance:?}"
    );
    // Subtract reconstructed lumen volume before allocating unresolved blood pools.
    let measured = geometry.map(|channels| {
        assert_eq!(channels.len(), edges.len());
        let mut volumes = BTreeMap::new();
        for (e, &volume) in edges.iter().zip(&channels) {
            assert!(volume.is_finite() && volume > 0.);
            *volumes.entry(e["pool"].as_str().unwrap()).or_insert(0.) += volume;
        }
        (channels, volumes)
    });
    let nodes = balance.keys().collect::<Vec<_>>();
    let mut code = format!("static {key}: [Edge; {}] = [\n", edges.len());
    for (i, e) in edges.iter().enumerate() {
        let index = |k: &str| nodes.binary_search(&&e[k].as_str().unwrap()).unwrap();
        let (from, to) = (index("from"), index("to"));
        let name = e["pool"].as_str().unwrap();
        let q = e["flow"].as_f64().unwrap();
        let ml = measured.each_ref().map(|(geometry, volumes)| {
            let remaining = network["volumeMl"][name].as_f64().unwrap() - volumes[name];
            assert!(remaining >= 0., "Vessels exceed the {name} pool");
            geometry[i] + remaining * q / total[name] as f64
        });
        code.push_str(&format!(
            "Edge {{from: {from}, to: {to}, flow: {q:?}, volume: {ml:?}, pool: {name:?}, source:{:?}, destination:{:?}}},\n",
            e["from"].as_str().unwrap(), e["to"].as_str().unwrap()
        ));
    }
    code.push_str("];\n");
    code
}

fn main() {
    let network = read("circulation");
    let original = network["edges"].as_array().unwrap();
    let bodies = ["female", "male"];
    for body in bodies {
        let records = read(&format!("vessels/anatomy-{body}"));
        let list = records.as_array().unwrap();
        assert_eq!(list.len(), original.len());
        for (row, e) in list.iter().zip(original) {
            assert_eq!(e["from"], row["from"]);
            assert_eq!(e["to"], row["to"]);
            assert!(row["volume"].as_f64().unwrap() > 0.);
        }
    }
    let saved = read("volumes");
    let volumes =
        |key: &str| bodies.map(|body| serde_json::from_value(saved[key][body].clone()).unwrap());
    let mut code = emit("INTAKE_V2", original, &network, volumes("oral.2"));
    let pelvic = read("iliac");
    let organ = read("viscera");
    let mut edges = original.clone();
    for change in [&pelvic, &organ]
        .into_iter()
        .flat_map(|data| data["changes"].as_array().unwrap())
    {
        let index = change["index"].as_u64().unwrap() as usize;
        if index == edges.len() {
            edges.push(change.clone())
        } else {
            edges[index] = change.clone()
        }
    }
    let fitted = bodies.map(|body| serde_json::from_value(organ["volumes"][body].clone()).unwrap());
    code.push_str(&emit("INTAKE_V3", &edges, &network, volumes("oral.3")));
    code.push_str(&emit("EDGES", &edges, &network, fitted));
    let first = edges
        .iter()
        .position(|e| e["from"] == "gut" && e["to"] == "portal")
        .unwrap();
    code.push_str(&format!(
        "const N: usize = {};\nconst ABSORPTION: usize = {first};\n",
        edges.len()
    ));
    let flow = |sources: &[&str]| {
        edges
            .iter()
            .filter(|e| sources.contains(&e["from"].as_str().unwrap()))
            .map(|e| e["flow"].as_f64().unwrap())
            .sum::<f64>()
    };
    let share = flow(&["rFoot", "lFoot"]) / flow(&["lv"]);
    assert!(share > 0. && share < 1.);
    code.push_str(&format!("pub(crate) const REST_SHARE:f64={share:?};\n"));
    let map = read("distribution");
    let mut mapped = BTreeMap::new();
    let tissues: Vec<_> = map["tissues"]
        .as_array()
        .unwrap()
        .iter()
        .map(|t| {
            let name = t["from"].as_str().unwrap();
            let paths: Vec<_> = edges
                .iter()
                .enumerate()
                .filter(|(_, e)| e["from"] == name)
                .collect();
            assert_eq!(paths.len(), 1, "Non-unique tissue bed {name}");
            let volume = t["volume"].as_f64().unwrap_or(0.);
            assert!(t["volume"].is_null() || volume > 0.);
            assert!(mapped.insert(name, volume).is_none());
            (paths[0].0, volume)
        })
        .collect();
    assert!(mapped.values().any(|&v| v == 0.));
    assert!(mapped.values().sum::<f64>() < 3500.);
    code.push_str(&format!(
        "const TISSUES: [(usize,f64);{}]={tissues:?};\n",
        tissues.len()
    ));
    fs::write(
        PathBuf::from(env::var_os("OUT_DIR").unwrap()).join("network.rs"),
        code,
    )
    .unwrap();
}
