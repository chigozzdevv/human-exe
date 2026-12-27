use anyhow::{Context, Result, ensure};
use human_tools::math::{Formula, Symbols, element, order};
use roxmltree::{Document, Node};

struct Flux {
    reaction: usize,
    species: usize,
    factor: f64,
}

pub struct Model {
    ids: Symbols,
    vars: Vec<f64>,
    stack: Vec<f64>,
    order: Vec<usize>,
    functions: Vec<Formula>,
    rates: Vec<Formula>,
    fluxes: Vec<Flux>,
    states: Vec<usize>,
    pub amounts: std::collections::BTreeMap<String, f64>,
}

fn entries<'a, 's>(n: Node<'a, 's>, list: &str, kind: &str) -> Vec<Node<'a, 's>> {
    n.children()
        .filter(|item| item.has_tag_name(list))
        .flat_map(|m| m.children())
        .filter(|item| item.has_tag_name(kind))
        .collect()
}

impl Model {
    pub fn parse(xml: &str, inputs: &[(&str, f64)]) -> Result<Self> {
        let doc = Document::parse(xml)?;
        let root = element(doc.root_element(), "model")?;
        ensure!(
            root.attribute("timeUnits") == Some("min")
                && root.attribute("substanceUnits") == Some("mmole"),
            "Model units"
        );
        let mut ids = Symbols::new();
        let mut vars = Vec::new();
        let mut fluxes = Vec::new();
        let mut states = Vec::new();
        let mut stack = Vec::new();
        let mut functions = Vec::new();
        let mut rates = Vec::new();
        let chemicals = entries(root, "listOfSpecies", "species");
        let reactions = entries(root, "listOfReactions", "reaction");
        for n in entries(root, "listOfCompartments", "compartment")
            .into_iter()
            .chain(entries(root, "listOfParameters", "parameter"))
            .chain(chemicals.iter().copied())
            .chain(reactions.iter().copied())
        {
            let id = n.attribute("id").context("Missing identifier")?;
            ensure!(
                ids.insert(id.to_owned(), vars.len()).is_none(),
                "Duplicate {id}"
            );
            let raw = ["size", "value", "initialConcentration", "initialAmount"]
                .iter()
                .find_map(|v| n.attribute(*v));
            let value: f64 = raw.unwrap_or("NaN").parse()?;
            let area =
                n.has_tag_name("compartment") && n.attribute("spatialDimensions") == Some("2");
            vars.push(if area && value.is_nan() { 0. } else { value });
        }
        for &(id, value) in inputs {
            vars[*ids.get(id).context("Unknown input")?] = value;
        }
        let count = vars.len();
        let mut dynamic = vec![false; count];
        let mut boundary = vec![false; count];
        for n in entries(root, "listOfRules", "assignmentRule") {
            let id = n.attribute("variable").unwrap();
            functions.push(Formula::new(ids[id], n, &ids).with_context(|| format!("Rule {id}"))?);
            boundary[ids[id]] = true;
        }
        for n in entries(root, "listOfRules", "rateRule") {
            let id = n.attribute("variable").unwrap();
            rates.push(Formula::new(ids[id], n, &ids)?);
            dynamic[ids[id]] = true;
        }
        for n in &reactions {
            let id = n.attribute("id").unwrap();
            functions.push(
                Formula::new(ids[id], element(*n, "kineticLaw")?, &ids)
                    .with_context(|| format!("Reaction {id}"))?,
            );
        }
        let continuous = functions.len();
        for n in entries(root, "listOfInitialAssignments", "initialAssignment") {
            functions.push(Formula::new(ids[n.attribute("symbol").unwrap()], n, &ids)?);
        }
        let sorted = order(&functions, count)?;
        for &j in &sorted {
            let r = &functions[j];
            vars[r.dest] = r.eval(&vars, &mut stack);
        }
        functions.truncate(continuous);
        let mut factors = vec![1.; count];
        for n in &chemicals {
            let i = ids[n.attribute("id").unwrap()];
            if boundary[i]
                || n.attribute("boundaryCondition") == Some("true")
                || n.attribute("constant") == Some("true")
            {
                boundary[i] = true;
                continue;
            }
            let volume = vars[ids[n.attribute("compartment").unwrap()]];
            ensure!(
                volume.is_finite() && volume > 0.,
                "Invalid compartment volume"
            );
            let amount = n.attribute("hasOnlySubstanceUnits") == Some("true");
            if amount && n.has_attribute("initialConcentration") {
                vars[i] *= volume
            }
            if !amount && n.has_attribute("initialAmount") {
                vars[i] /= volume
            }
            let unit = n
                .attribute("conversionFactor")
                .map_or(1., |id| vars[ids[id]]);
            factors[i] = if amount { unit } else { unit / volume };
        }
        for n in &reactions {
            let reaction = ids[n.attribute("id").unwrap()];
            for (list, sign) in [("listOfReactants", -1.), ("listOfProducts", 1.)] {
                for s in entries(*n, list, "speciesReference") {
                    let species = ids[s.attribute("species").unwrap()];
                    if boundary[species] {
                        continue;
                    }
                    let multiplier = s.attribute("stoichiometry").unwrap_or("1").parse::<f64>()?;
                    fluxes.push(Flux {
                        reaction,
                        species,
                        factor: sign * multiplier * factors[species],
                    });
                    dynamic[species] = true;
                }
            }
        }
        for (i, is_state) in dynamic.iter().enumerate() {
            if *is_state {
                states.push(i)
            }
        }
        let mut order = Vec::new();
        for j in sorted.into_iter().filter(|&j| j < continuous) {
            let r = &functions[j];
            if r.reads().any(|i| dynamic[i]) {
                dynamic[r.dest] = true;
                order.push(j)
            } else {
                vars[r.dest] = r.eval(&vars, &mut stack)
            }
        }
        for n in entries(root, "listOfCompartments", "compartment") {
            ensure!(
                !dynamic[ids[n.attribute("id").unwrap()]],
                "Variable volume needs an amount balance"
            );
        }
        for (key, &i) in &ids {
            ensure!(
                dynamic[i] || vars[i].is_finite(),
                "Non-finite initial {key}"
            );
        }
        let mut amounts = std::collections::BTreeMap::new();
        for n in &chemicals {
            let name = n.attribute("id").unwrap();
            let i = ids[name];
            if states.contains(&i) {
                let volume = if n.attribute("hasOnlySubstanceUnits") == Some("true") {
                    1.
                } else {
                    vars[ids[n.attribute("compartment").unwrap()]]
                };
                amounts.insert(name.to_owned(), volume);
            }
        }
        let mut model = Self {
            amounts,
            ids,
            vars,
            order,
            stack,
            functions,
            rates,
            fluxes,
            states,
        };
        model.evaluate();
        model.check()?;
        Ok(model)
    }
    fn evaluate(&mut self) {
        for &j in &self.order {
            let r = &self.functions[j];
            self.vars[r.dest] = r.eval(&self.vars, &mut self.stack)
        }
    }
    fn check(&self) -> Result<()> {
        if let Some(bad) = self.vars.iter().position(|v| !v.is_finite()) {
            let name = self.ids.iter().find(|(_, i)| **i == bad).unwrap().0;
            anyhow::bail!("Non-finite {name}");
        }
        Ok(())
    }
    fn rates(&mut self, x: &[f64], out: &mut [f64], k: &mut [f64]) {
        for (j, &i) in self.states.iter().enumerate() {
            self.vars[i] = x[j];
            k[i] = 0.
        }
        self.evaluate();
        for f in &self.rates {
            k[f.dest] = f.eval(&self.vars, &mut self.stack)
        }
        for f in &self.fluxes {
            k[f.species] += self.vars[f.reaction] * f.factor
        }
        for (j, &i) in self.states.iter().enumerate() {
            out[j] = k[i]
        }
    }
    pub fn run(
        mut self,
        substeps: usize,
        samples: usize,
        channels: &[String],
    ) -> Result<Vec<Vec<f64>>> {
        let keys: Vec<usize> = channels
            .iter()
            .map(|key| {
                self.ids
                    .get(key)
                    .copied()
                    .with_context(|| format!("Missing {key}"))
            })
            .collect::<Result<_>>()?;
        let mut data = vec![Vec::with_capacity(samples); keys.len()];
        let h = 1. / substeps as f64;
        let mut x: Vec<_> = self.states.iter().map(|i| self.vars[*i]).collect();
        let mut step = super::step::Solver::new(h, x.len());
        let mut k = vec![0.; self.vars.len()];
        for t in 0..samples {
            if t > 0 {
                for _ in 0..substeps {
                    step.advance(&mut x, &mut |x, out| self.rates(x, out, &mut k))
                        .with_context(|| format!("Solve at minute {t}"))?;
                }
                for (j, &i) in self.states.iter().enumerate() {
                    self.vars[i] = x[j]
                }
                self.evaluate();
                self.check()
                    .with_context(|| format!("Integration at {t} minutes"))?;
            }
            for (i, &index) in keys.iter().enumerate() {
                data[i].push(self.vars[index])
            }
        }
        Ok(data)
    }
}
