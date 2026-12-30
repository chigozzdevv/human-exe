use super::{Bytes, Line, OnceCell, StatusCode, Voice};
use crate::assistant::speech::SAMPLE_RATE;
use std::ops::Range;

const BLOCK: usize = SAMPLE_RATE / 100;
const MAX_LINES: usize = 4;
const MAX_CHARS: usize = 300;

pub(super) struct Reading {
    pub lines: Vec<Line>,
    takes: Vec<Take>,
}

struct Take {
    range: Range<usize>,
    clips: OnceCell<Option<Vec<Bytes>>>,
}

impl Reading {
    pub fn new(lines: Vec<Line>) -> Self {
        let mut takes = Vec::new();
        let mut start = 0;
        while start < lines.len() {
            let mut end = start;
            let mut chars = 0;
            for line in lines.iter().skip(start).take(MAX_LINES) {
                chars += line.text.chars().count() + 1;
                if chars > MAX_CHARS && end > start {
                    break;
                }
                end += 1;
            }
            if lines.len() == end + 1 && end > start + 2 {
                end -= 1;
            }
            takes.push(Take {
                range: start..end,
                clips: OnceCell::new(),
            });
            start = end;
        }
        Self { lines, takes }
    }

    pub async fn audio(
        &self,
        index: usize,
        voice: &Voice,
        client: &reqwest::Client,
    ) -> Result<Bytes, StatusCode> {
        let take = self
            .takes
            .iter()
            .find(|t| t.range.contains(&index))
            .ok_or(StatusCode::NOT_FOUND)?;
        if take.range.len() > 1 {
            let clips = take
                .clips
                .get_or_try_init(|| async {
                    let lines = &self.lines[take.range.clone()];
                    let text = lines
                        .iter()
                        .map(|line| line.text.as_str())
                        .collect::<Vec<_>>()
                        .join(" ");
                    let sound = voice.speak(client, &text).await?;
                    let weights = lines
                        .iter()
                        .map(|line| weight(&line.text))
                        .collect::<Vec<_>>();
                    Ok::<_, StatusCode>(split(&sound, &weights))
                })
                .await?;
            if let Some(clips) = clips {
                return Ok(clips[index - take.range.start].clone());
            }
        }
        let line = &self.lines[index];
        line.audio
            .get_or_try_init(|| voice.speak(client, &line.text))
            .await
            .cloned()
    }
}

fn weight(text: &str) -> f64 {
    text.split_whitespace()
        .map(|word| 2.0 + word.chars().filter(|c| c.is_alphanumeric()).count() as f64)
        .sum()
}

#[derive(Clone, Copy)]
struct Pause {
    start: usize,
    end: usize,
}

impl Pause {
    fn center(self) -> usize {
        (self.start + self.end) / 2 * BLOCK * 2
    }
}

fn pauses(pcm: &[u8]) -> Vec<Pause> {
    let energy = pcm
        .chunks(BLOCK * 2)
        .map(|block| {
            block
                .chunks_exact(2)
                .map(|b| i16::from_le_bytes([b[0], b[1]]).unsigned_abs() as usize)
                .sum::<usize>()
                / BLOCK
        })
        .collect::<Vec<_>>();
    if energy.is_empty() {
        return Vec::new();
    }
    let mut levels = energy.clone();
    let upper = *levels.select_nth_unstable(energy.len() * 9 / 10).1;
    let floor = (upper / 15).clamp(8, 350);
    let mut quiet = Vec::new();
    let mut start = 0;
    for (i, &level) in energy.iter().enumerate() {
        if level <= floor {
            continue;
        }
        if start == 0 || i - start >= 10 {
            quiet.push(Pause { start, end: i });
        }
        start = i + 1;
    }
    quiet.push(Pause {
        start,
        end: energy.len(),
    });
    quiet
}

// Match all sentences to quiet intervals together so an early comma cannot shift every later cut.
fn split(pcm: &Bytes, weights: &[f64]) -> Option<Vec<Bytes>> {
    let gaps = pauses(pcm);
    let last = gaps.len().checked_sub(1)?;
    if last < weights.len() || weights.is_empty() {
        return None;
    }
    let length = (gaps[last].start - gaps[0].end) as f64;
    let scale = length / weights.iter().sum::<f64>();
    let mut cost = vec![f64::INFINITY; gaps.len()];
    cost[0] = 0.;
    let mut path = vec![vec![0; gaps.len()]; weights.len()];
    for (i, &w) in weights.iter().enumerate() {
        let mut next = vec![f64::INFINITY; gaps.len()];
        for (a, &prior) in cost.iter().enumerate().filter(|(_, c)| c.is_finite()) {
            for b in a + 1..=last {
                let spoken = (gaps[b].start - gaps[a].end) as f64;
                let ratio = spoken / (scale * w);
                if ratio > 1.58 || spoken > 1100. {
                    break;
                }
                if ratio < 0.55 || spoken < 35. {
                    continue;
                }
                let pause = (gaps[b].end - gaps[b].start) as f64;
                let penalty = if b == last {
                    0.
                } else {
                    (1. - pause / 40.).max(0.).powi(2)
                };
                let value = prior + ratio.ln().powi(2) + penalty * 0.36;
                if value < next[b] {
                    next[b] = value;
                    path[i][b] = a;
                }
            }
        }
        cost = next;
    }
    if cost[last] > 0.16 * weights.len() as f64 {
        return None;
    }
    let mut clips = Vec::with_capacity(weights.len());
    let mut end = pcm.len();
    let mut b = last;
    for row in path.iter().rev() {
        b = row[b];
        let start = if b == 0 { 0 } else { gaps[b].center() };
        if end - start > 24 * SAMPLE_RATE {
            return None;
        }
        clips.push(pcm.slice(start..end));
        end = start;
    }
    clips.reverse();
    Some(clips)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sound(pattern: &[(usize, i16)]) -> Bytes {
        let mut data = Vec::new();
        for &(blocks, level) in pattern {
            for i in 0..blocks * BLOCK {
                data.extend_from_slice(&(if i % 2 == 0 { level } else { -level }).to_le_bytes());
            }
        }
        data.into()
    }

    #[test]
    fn alignment_skips_a_comma_and_keeps_every_sample_in_order() {
        let pcm = sound(&[
            (8, 0),
            (64, 1200),
            (14, 0),
            (60, 900),
            (38, 0),
            (181, 1100),
            (31, 0),
            (107, 1300),
            (9, 0),
        ]);
        let clips = split(&pcm, &[14., 18., 11.]).unwrap();
        assert_eq!(clips.len(), 3);
        assert_eq!(clips[0].len(), 165 * BLOCK * 2);
        assert_eq!(clips[2].len(), 132 * BLOCK * 2);
        assert_eq!(clips.concat(), pcm);
    }

    #[test]
    fn uncertain_pauses_cannot_cut_a_word_or_merge_two_lines() {
        let audible = sound(&[(10, 0), (180, 1200), (6, 0), (195, 1300), (18, 0)]);
        assert!(split(&audible, &[1., 1.]).is_none());
        let skewed = sound(&[(12, 0), (50, 900), (24, 0), (365, 1300)]);
        assert!(split(&skewed, &[2., 2.]).is_none());
        assert!(split(&sound(&[(200, 0)]), &[1., 1.]).is_none());
        assert!(split(&Bytes::new(), &[1., 1.]).is_none());
    }

    #[test]
    fn long_films_keep_sentence_boundaries_and_avoid_an_orphan_ending() {
        let lines = (0..17)
            .map(|_| Line {
                text: "A sentence.".into(),
                focus: String::new(),
                audio: OnceCell::new(),
            })
            .collect();
        let reading = Reading::new(lines);
        assert_eq!(
            reading
                .takes
                .iter()
                .map(|take| take.range.clone())
                .collect::<Vec<_>>(),
            [0..4, 4..8, 8..12, 12..15, 15..17]
        );
        assert_eq!(weight("One two."), weight("One  two!"));
    }
}
