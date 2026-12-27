use anyhow::{Context, Result, ensure};
use human_tools::math::{Formula, Symbols, element, order, rate_name};
use roxmltree::{Document, Node};

pub struct Model {
    pub ids: Symbols,
    pub initial: Vec<f64>,
    time: usize,
    formulas: Vec<Formula>,
    rates: Vec<(usize, usize)>,
    stack: Vec<f64>,
    values: Vec<f64>,
}

impl Model {
    pub fn parse(xml: &str) -> Result<Self> {
        let doc = Document::parse(xml)?;
        let root = doc.root_element();
        ensure!(
            root.attribute("name") == Some("heldt_lpc_2002"),
            "Wrong model"
        );
        let component = element(root, "component")?;
        let mut ids = Symbols::new();
        let mut values = Vec::new();
        let mut units = std::collections::HashMap::new();
        for var in component.children().filter(|n| n.has_tag_name("variable")) {
            let key = var.attribute("name").context("Variable name")?;
            let value: f64 = var.attribute("initial_value").unwrap_or("NaN").parse()?;
            ensure!(
                ids.insert(key.into(), values.len()).is_none(),
                "Duplicate variable {key}"
            );
            values.push(value);
            units.insert(key, var.attribute("units").context("Variable units")?);
        }
        for (key, unit) in [
            ("HR", "ratepm"),
            ("t", "s"),
            ("Fra", "flow"),
            ("Frv", "flow"),
            ("Fla", "flow"),
            ("Flv", "flow"),
            ("Vlv", "mL"),
            ("Plv", "mmHg"),
            ("VBcirc", "mL"),
            ("Paop", "mmHg"),
            ("Ppap", "mmHg"),
        ] {
            ensure!(
                units.get(key) == Some(&unit),
                "Incompatible units for {key}"
            );
        }
        let time = ids["t"];
        values[time] = 0.;
        let mut rates = Vec::new();
        let mut expressions = Vec::new();
        for eq in element(component, "math")?
            .children()
            .filter(Node::is_element)
        {
            let sides = eq.children().filter(Node::is_element).collect::<Vec<_>>();
            ensure!(eq.has_tag_name("apply") && sides.len() == 3 && sides[0].has_tag_name("eq"));
            let lhs = sides[1];
            let target = if lhs.has_tag_name("ci") {
                ids[lhs.text().context("Variable")?.trim()]
            } else {
                let name = rate_name(lhs)?;
                let slot = values.len();
                let state = ids[&name[2..]];
                ensure!(values[state].is_finite() && ids.insert(name, slot).is_none());
                rates.push((state, slot));
                values.push(f64::NAN);
                slot
            };
            expressions.push((target, sides[2]));
        }
        ensure!(rates.len() == 30 && expressions.len() == 133);
        let rules = expressions
            .into_iter()
            .map(|(k, n)| Formula::expression(k, n, &ids))
            .collect::<Result<Vec<_>>>()?;
        let schedule = order(&rules, values.len())?;
        let mut take = rules.into_iter().map(Some).collect::<Vec<_>>();
        let formulas = schedule
            .into_iter()
            .map(|i| take[i].take().unwrap())
            .collect();
        let initial = values.clone();
        Ok(Self {
            ids,
            initial,
            time,
            formulas,
            rates,
            stack: Vec::new(),
            values,
        })
    }

    fn eval(&mut self, t: f64, state: &[f64], k: Option<&[f64]>, step: f64) {
        self.values[self.time] = t;
        for (i, &(key, _)) in self.rates.iter().enumerate() {
            self.values[key] = state[key] + k.map_or(0., |v| v[i] * step)
        }
        for f in &self.formulas {
            self.values[f.dest] = f.eval(&self.values, &mut self.stack)
        }
    }

    pub fn run(
        &mut self,
        per_beat: usize,
        mut sample: impl FnMut(usize, &[f64]) -> Result<()>,
    ) -> Result<()> {
        let mut state = self.initial.clone();
        let h = 60. / (state[self.ids["HR"]] * per_beat as f64);
        let mut slope = [[0.; 30]; 4];
        for i in 0..=3 * per_beat {
            let t = i as f64 * h;
            for (j, dt) in [0., h / 2., h / 2., h].into_iter().enumerate() {
                let k = j.checked_sub(1).map(|n| slope[n].as_slice());
                self.eval(t + dt, &state, k, dt);
                if j == 0 {
                    sample(i, &self.values)?;
                    if i == 3 * per_beat {
                        return Ok(());
                    }
                }
                for (index, &(_, rate)) in self.rates.iter().enumerate() {
                    slope[j][index] = self.values[rate]
                }
            }
            for (index, &(id, _)) in self.rates.iter().enumerate() {
                let [a, b, c, d] = slope.each_ref().map(|s| s[index]);
                state[id] += h * (a + 2. * b + 2. * c + d) / 6.;
            }
        }
        Ok(())
    }
}
