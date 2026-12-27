use anyhow::{Context, Result, bail, ensure};
use roxmltree::Node;
use std::collections::HashMap;

#[derive(Clone, Copy, Debug)]
pub enum Op {
    Read(usize),
    Const(f64),
    Add,
    Sub,
    Mul,
    Div,
    Neg,
    Power,
    Max,
    Ln,
    Exp,
    Log,
    Log10,
    Sqrt,
    Cos,
    Abs,
    Floor,
    Le,
    Lt,
    Ge,
    Gt,
    And,
    IfFalse(usize),
    Jump(usize),
}
#[derive(Debug)]
pub struct Formula {
    pub dest: usize,
    pub ops: Vec<Op>,
}

pub type Symbols = HashMap<String, usize>;

pub fn element<'a, 's>(n: Node<'a, 's>, name: &str) -> Result<Node<'a, 's>> {
    n.children()
        .find(|c| c.has_tag_name(name))
        .with_context(|| format!("Missing {name}"))
}

pub fn rate_name(n: Node<'_, '_>) -> Result<String> {
    let nodes: Vec<_> = n.children().filter(Node::is_element).collect();
    ensure!(
        nodes.len() == 3
            && nodes[0].has_tag_name("diff")
            && nodes[1].has_tag_name("bvar")
            && element(nodes[1], "ci")?.text().map(str::trim) == Some("t")
            && nodes[2].has_tag_name("ci"),
        "Expected a time derivative"
    );
    Ok(format!(
        "d/{}",
        nodes[2]
            .text()
            .context("Missing differentiated variable")?
            .trim()
    ))
}

fn compile(n: Node<'_, '_>, ids: &Symbols, out: &mut Vec<Op>) -> Result<()> {
    match n.tag_name().name() {
        "pi" => out.push(Op::Const(std::f64::consts::PI)),
        "piecewise" => {
            let mut skip = Vec::new();
            let mut fallback = false;
            for branch in n.children().filter(Node::is_element) {
                ensure!(!fallback, "Unreachable piecewise branch");
                let args: Vec<_> = branch.children().filter(Node::is_element).collect();
                if branch.has_tag_name("otherwise") && args.len() == 1 {
                    compile(args[0], ids, out)?;
                    fallback = true;
                } else {
                    ensure!(
                        branch.has_tag_name("piece") && args.len() == 2,
                        "Invalid piecewise expression"
                    );
                    compile(args[1], ids, out)?;
                    let cond = out.len();
                    out.push(Op::IfFalse(0));
                    compile(args[0], ids, out)?;
                    skip.push(out.len());
                    out.push(Op::Jump(0));
                    out[cond] = Op::IfFalse(out.len());
                }
            }
            ensure!(
                fallback && !skip.is_empty(),
                "Incomplete piecewise expression"
            );
            for i in skip {
                out[i] = Op::Jump(out.len())
            }
        }
        "ci" => {
            let id = n.text().context("Empty variable")?.trim();
            out.push(Op::Read(
                *ids.get(id)
                    .with_context(|| format!("Unknown symbol {id}"))?,
            ));
        }
        "cn" => {
            let mut parts = n
                .children()
                .filter(|v| v.is_text())
                .map(|v| v.text().unwrap().trim());
            let mut value: f64 = parts.next().context("Missing literal")?.parse()?;
            if n.attribute("type") == Some("e-notation") {
                value *= 10f64.powi(parts.next().context("Missing exponent")?.parse()?);
            }
            ensure!(
                value.is_finite() && parts.next().is_none(),
                "Invalid literal"
            );
            out.push(Op::Const(value));
        }
        "logbase" => compile(n.first_element_child().context("log base")?, ids, out)?,
        "apply" => {
            let mut args = n.children().filter(Node::is_element);
            let name = args.next().context("Operator")?.tag_name().name();
            if name == "diff" {
                let rate = rate_name(n)?;
                out.push(Op::Read(*ids.get(&rate).context("Missing derivative")?));
                return Ok(());
            }
            let args: Vec<_> = args.collect();
            let op = match (name, args.len()) {
                ("plus", 2..) => Op::Add,
                ("minus", 1) => Op::Neg,
                ("minus", 2) => Op::Sub,
                ("times", 2..) => Op::Mul,
                ("divide", 2) => Op::Div,
                ("power", 2) => Op::Power,
                ("max", 2..) => Op::Max,
                ("ln", 1) => Op::Ln,
                ("exp", 1) => Op::Exp,
                ("log", 2) => Op::Log,
                ("log", 1) => Op::Log10,
                ("root", 1) => Op::Sqrt,
                ("cos", 1) => Op::Cos,
                ("floor", 1) => Op::Floor,
                ("abs", 1) => Op::Abs,
                ("leq", 2) => Op::Le,
                ("lt", 2) => Op::Lt,
                ("geq", 2) => Op::Ge,
                ("gt", 2) => Op::Gt,
                ("and", 2..) => Op::And,
                _ => bail!("Unsupported operator {name}/{}", args.len()),
            };
            compile(args[0], ids, out)?;
            if args.len() == 1 {
                out.push(op)
            }
            for arg in &args[1..] {
                compile(*arg, ids, out)?;
                out.push(op);
            }
        }
        name => bail!("Unsupported MathML {name}"),
    }
    Ok(())
}

impl Formula {
    pub fn new(dest: usize, n: Node<'_, '_>, ids: &Symbols) -> Result<Self> {
        Self::expression(
            dest,
            element(n, "math")?
                .first_element_child()
                .context("Missing expression")?,
            ids,
        )
    }
    pub fn expression(dest: usize, n: Node<'_, '_>, ids: &Symbols) -> Result<Self> {
        let mut ops = Vec::new();
        compile(n, ids, &mut ops)?;
        Ok(Self { dest, ops })
    }
    pub fn reads(&self) -> impl Iterator<Item = usize> + '_ {
        self.ops
            .iter()
            .filter_map(|v| if let Op::Read(i) = v { Some(*i) } else { None })
    }
    pub fn eval(&self, vars: &[f64], stack: &mut Vec<f64>) -> f64 {
        stack.clear();
        let mut pc = 0;
        while let Some(op) = self.ops.get(pc) {
            pc += 1;
            match *op {
                Op::Const(v) => stack.push(v),
                Op::Read(i) => stack.push(vars[i]),
                Op::IfFalse(next) => {
                    if stack.pop().unwrap() == 0. {
                        pc = next
                    }
                }
                Op::Jump(next) => pc = next,
                Op::Neg
                | Op::Ln
                | Op::Exp
                | Op::Cos
                | Op::Abs
                | Op::Log10
                | Op::Floor
                | Op::Sqrt => {
                    let v = stack.last_mut().unwrap();
                    *v = match op {
                        Op::Neg => -*v,
                        Op::Cos => v.cos(),
                        Op::Abs => v.abs(),
                        Op::Log10 => v.log10(),
                        Op::Floor => v.floor(),
                        Op::Sqrt => v.sqrt(),
                        Op::Ln => v.ln(),
                        _ => v.exp(),
                    };
                }
                _ => {
                    let b = stack.pop().unwrap();
                    let a = stack.last_mut().unwrap();
                    *a = match *op {
                        Op::Add => *a + b,
                        Op::Sub => *a - b,
                        Op::Mul => *a * b,
                        Op::Div => *a / b,
                        Op::Power => a.powf(b),
                        Op::Max => a.max(b),
                        Op::Log => b.log(*a),
                        Op::Le => f64::from(*a <= b),
                        Op::Lt => f64::from(*a < b),
                        Op::Ge => f64::from(*a >= b),
                        Op::Gt => f64::from(*a > b),
                        Op::And => f64::from(*a != 0. && b != 0.),
                        _ => unreachable!(),
                    }
                }
            }
        }
        debug_assert_eq!(stack.len(), 1);
        stack[0]
    }
}

pub fn order(rules: &[Formula], len: usize) -> Result<Vec<usize>> {
    let mut ready = vec![true; len];
    for r in rules {
        ensure!(
            r.dest < len && r.reads().all(|i| i < len),
            "Symbol outside model"
        );
        ensure!(ready[r.dest], "Duplicate assignment");
        ready[r.dest] = false;
    }
    let mut sorted = Vec::new();
    while sorted.len() < rules.len() {
        let before = sorted.len();
        for (i, r) in rules.iter().enumerate() {
            if !ready[r.dest] && r.reads().all(|j| ready[j]) {
                ready[r.dest] = true;
                sorted.push(i)
            }
        }
        ensure!(before < sorted.len(), "Cyclic model rules");
    }
    Ok(sorted)
}

#[cfg(test)]
mod tests {
    use super::*;
    use roxmltree::Document;

    fn from_math(body: &str, dest: usize) -> Result<Formula> {
        let doc = Document::parse(body)?;
        let ids = Symbols::from([("t".into(), 0), ("x".into(), 1), ("d/x".into(), 2)]);
        Formula::expression(dest, doc.root_element(), &ids)
    }

    #[test]
    fn nested_piecewise_and_derivative_select_the_first_valid_branch() -> Result<()> {
        let f = from_math(
            "<apply><plus/><cn>7</cn><piecewise>
        <piece><cn>1</cn><apply><leq/><ci>t</ci><cn>0</cn></apply></piece>
        <piece><apply><diff/><bvar><ci>t</ci></bvar><ci>x</ci></apply>
        <apply><lt/><ci>t</ci><cn>1</cn></apply></piece>
        <otherwise><piecewise>
        <piece><cn>3</cn><apply><gt/><ci>x</ci><cn>0</cn></apply></piece>
        <otherwise><cn>4</cn></otherwise></piecewise></otherwise></piecewise></apply>",
            1,
        )?;
        let mut stack = Vec::new();
        for (t, x, expected) in [(0., -1., 8.), (0.5, 0., 9.), (1., 1., 10.), (1., 0., 11.)] {
            assert_eq!(f.eval(&[t, x, 2.], &mut stack), expected)
        }
        Ok(())
    }

    #[test]
    fn bad_derivatives_and_missing_cases_are_rejected() {
        for source in [
            "<apply><diff/><bvar><ci>x</ci></bvar><ci>t</ci></apply>",
            "<piecewise><piece><cn>1</cn><ci>t</ci></piece></piecewise>",
            "<piecewise><otherwise><cn>1</cn></otherwise><piece><cn>1</cn><ci>t</ci></piece></piecewise>",
            "<apply><unknown/><ci>x</ci></apply>",
        ] {
            assert!(from_math(source, 1).is_err())
        }
    }

    #[test]
    fn rules_are_sorted_or_rejected_before_integration() -> Result<()> {
        let mut valid = [
            from_math("<ci>x</ci>", 2)?,
            from_math("<cn type=\"e-notation\">1.5<sep/>2</cn>", 1)?,
        ];
        assert_eq!(order(&valid, 3)?, [1, 0]);
        assert_eq!(valid[1].eval(&[], &mut vec![]), 150.);
        assert!(order(&valid, 2).is_err());
        valid[1] = from_math("<ci>d/x</ci>", 1)?;
        assert!(order(&valid, 3).is_err());
        valid[1].dest = 2;
        assert!(order(&valid, 3).is_err());
        Ok(())
    }
}
