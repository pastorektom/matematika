import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deriveWithSteps } from '../js/derive-steps.js';
import topics from '../js/topics/index.js';
import { makeRng } from '../js/rng.js';

// Regresní test: v šablonových řetězcích JS znamená `\c` jen „c“ (a `\f`, `\t`, `\b`, `\v`, `\0` řídicí znaky),
// takže z `\cdot` vznikl text „cdot“. Kontrolujeme, že v TeXu nezůstalo holé jméno příkazu ani řídicí znak.
const EXPRS = ['e^(-2x)', 'e^(x^2-7x+5)', 'sin(x)^3', 'x*e^x*cos(x)', 'ln(x)/x', 'sqrt(1+x^2)', '(3x+1)^5', 'tg(x)/x', '2^x*x', 'arctg(x)/x^2',
  'x^2*sin(x)', '2*e^(3x)', 'x^2*e^x/sin(x)', 'sin(x^2)', 'e^x*cos(x)', 'x^3*e^(2x)', 'ln(sin(x))', 'sin(x)*cos(x)', '(x^2+1)/(x-1)', 'x^2*sin(x)*ln(x)',
  '2^x*x^3*cos(x)', '5', 'x', '-x', '3x-2x', '1/x', 'sqrt(x)', 'x^2', 'x^(-2)', '3x^4-5x^2+7x-1', 'sin(x)', 'cos(x)', 'cotg(x)', 'ln(x)', 'e^(-x)',
  'arcsin(x)', 'arccos(x)', 'arccotg(x)', 'log(3x,5)', 'ln(x^2+1)', 'cos(x/2)', 'e^(x^2)', 'sqrt(sin(x)+2)', 'arcsin(x/2)', '(x^2+1)^3', '(2x-1)^(1/3)',
  'x/(x^2+1)', 'cos(x)/(1+x^2)', 'ln(ln(x))', 'sin(cos(x))', 'ln(x+sqrt(x^2+1))', 'e^x*sin(x)*cos(x)', '(x*e^x)/(1+cos(x)^2)', '3^x*sin(x)', 'pi*x^2',
  '-sin(x)', 'cos(x)^2', '(sin(x)+cos(x))^2', 'x^2*(x+1)^3', 'x*sqrt(x)', 'x/sqrt(1-x^2)', 'arctg(1/x)', 'e^(1/x)', 'ln(2x+1)^2', 'e^(3x+1)', 'sin(2x)',
  'ln(5x)', '(4x-1)^3', 'cos(-x)', '(5x)^3', 'e^(-2x)*x'];

const BARE = /cdot|frac|sqrt|left|right|arcsin|arctan|times|quad|text|boxed|(?<![A-Za-z])(?:sin|cos|tan|cot|ln|exp)(?![A-Za-z])|(?<![A-Za-z])pi(?![A-Za-z])/;
// odstraní legální příkazy (\cdot, \left( …) a obsah \text{…}, \operatorname{…}, \htmlClass{…}
const strip = (t) => t.replace(/\\(?:text|operatorname|mathrm|htmlClass)\{[^{}]*\}/g, '').replace(/\\[a-zA-Z]+/g, '');
// eslint-disable-next-line no-control-regex
const CTRL = /[\u0000-\u0008\u000B-\u001F]/;

function checkTex(tex, where) {
  assert.doesNotMatch(tex, CTRL, `${where}: řídicí znak v TeXu ${JSON.stringify(tex)}`);
  const m = strip(tex).match(BARE);
  assert.equal(m, null, `${where}: holé jméno příkazu „${m && m[0]}“ v ${tex}`);
}
function checkText(text, where) {
  if (text == null) return;
  assert.doesNotMatch(text, CTRL, `${where}: řídicí znak v textu ${JSON.stringify(text)}`);
  (text.match(/\$[^$]*\$/g) || []).forEach((seg) => checkTex(seg.slice(1, -1), `${where} [${seg}]`));
}
function checkSteps(steps, where) {
  (steps || []).forEach((s, i) => {
    checkText(s.text, `${where} krok ${i + 1}`);
    checkText(s.title, `${where} nadpis ${i + 1}`);
    (s.board || []).forEach((l) => checkTex(l.tex, `${where} tabule`));
  });
}

test('derivace: texty kroků a tabule nemají zkomolené příkazy TeXu', () => {
  assert.ok(EXPRS.length >= 60);
  for (const e of EXPRS) {
    const r = deriveWithSteps(e);
    checkTex(r.fTex, `${e} fTex`);
    checkTex(r.answerTex, `${e} answerTex`);
    checkSteps(r.steps, e);
    (r.variants || []).forEach((v) => checkSteps(v.solution, `${e} ${v.id}`));
  }
});

test('všechny typy příkladů (derivace, limita, matice, determinant, soustavy, funkce)', () => {
  for (const id of ['derivace', 'limita', 'matice', 'determinant', 'soustavy', 'funkce']) {
    const topic = topics.find((t) => t.id === id);
    assert.ok(topic, id);
    for (const type of topic.types) {
      for (const seed of [1, 2, 3, 4]) {
        const where = `${id}/${type.id}/${seed}`;
        let p;
        try { p = type.generate(makeRng(seed)); if (!p.solution) p = type.solve(p); } catch (err) { assert.fail(`${where}: ${err.message}`); }
        checkTex(p.promptTex || '', `${where} zadání`);
        checkTex(p.answerTex || '', `${where} odpověď`);
        checkText(p.task, `${where} task`);
        checkText(p.conclusion, `${where} závěr`);
        checkSteps(p.solution, where);
      }
    }
  }
});

test('lineární a mocninné členy se tisknou bez vnitřní podoby x^1 a zbytečných závorek', () => {
  for (const e of ['e^(-2x)', 'e^(3x+1)', 'sin(2x)', 'ln(5x)', '(4x-1)^3', 'cos(-x)', '(5x)^3']) {
    const r = deriveWithSteps(e);
    const lines = [...r.steps, ...r.variants.flatMap((v) => v.solution)].flatMap((s) => s.board.map((l) => l.tex));
    lines.forEach((t) => {
      assert.doesNotMatch(t, /x\^\{1\}|x\^1(?!\d)/, `${e}: ${t}`);
      assert.doesNotMatch(t, /\\left\(-\d+\\right\)\s*(?:\\cdot\s*)?x(?![a-z])/, `${e}: ${t}`);
    });
  }
  const seminar = deriveWithSteps('e^(-2x)').variants[0].solution.flatMap((s) => s.board.map((l) => l.tex));
  assert.equal(seminar[0], "f'(x)=\\left(e^{-2x}\\right)'");
  assert.equal(seminar[1], "=e^{-2x}\\cdot \\left(-2x\\right)'");
});
