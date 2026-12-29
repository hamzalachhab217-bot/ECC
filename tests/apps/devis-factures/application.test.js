/**
 * Tests de la page elle-même : fichiers présents, aucun appel extérieur, rien d'interdit.
 *
 * Lancer : node tests/apps/devis-factures/application.test.js
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { APP, banc } = require('./banc');

const { test, lancer } = banc('devis-factures : page');
const lire = nom => fs.readFileSync(path.join(APP, nom), 'utf8');
const page = lire('index.html');
const scripts = [...page.matchAll(/<script src="([^"]+)"/g)].map(m => m[1]);
const fichiers = fs.readdirSync(path.join(APP, 'js')).map(f => 'js/' + f);
const sansCommentaires = t => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

test('charge chaque fichier une fois, et tous existent', () => {
  assert.strictEqual(new Set(scripts).size, scripts.length);
  for (const s of [...scripts, 'style.css']) assert.ok(fs.existsSync(path.join(APP, s)), s);
  assert.deepStrictEqual(scripts.filter(s => s.startsWith('js/')).sort(), fichiers.slice().sort());
});

test('charge les fichiers dans un ordre où chacun trouve ce qu’il lui faut', () => {
  const prets = new Set();
  for (const s of scripts.filter(x => x.startsWith('js/'))) {
    const code = sansCommentaires(lire(s));
    for (const m of code.matchAll(/^ {2}const \w+ = (?:noeud \? [^:]+ : )?racine\.DF\.(\w+);/gm)) assert.ok(prets.has(m[1]), `${s} lit DF.${m[1]} trop tôt`);
    for (const m of code.matchAll(/\(?racine\.DF(?: = racine\.DF \|\| \{\})?\)?\.(\w+) = /g)) prets.add(m[1]);
  }
  assert.ok(prets.has('app'));
});

test('chaque fichier se lit sans erreur de syntaxe', () => {
  for (const f of fichiers) assert.doesNotThrow(() => new vm.Script(lire(f), { filename: f }), f);
});

test('n’appelle aucun site extérieur', () => {
  const permis = [/^http:\/\/www\.w3\.org\//, /^https:\/\/wa\.me\//, /^http:\/\/www\.aiim\.org\//, /^http:\/\/ns\.adobe\.com\//, /^http:\/\/purl\.org\//];
  for (const f of [...fichiers, 'index.html', 'style.css']) {
    for (const [adresse] of sansCommentaires(lire(f)).matchAll(/https?:\/\/[^\s'"`<>)]+/g)) assert.ok(permis.some(p => p.test(adresse)), `${f} : ${adresse}`);
  }
  assert.doesNotMatch(page, /src="\/\/|href="\/\//);
});

test('n’utilise rien de bloqué ou de dangereux dans une page Claude', () => {
  const interdits = [/\balert\(/, /[^.\w]confirm\(/, /[^.\w]prompt\(/, /window\.open\(/, /window\.print\(/, /\.innerHTML\s*=/, /dangerouslySetInnerHTML/, /\beval\(/, /new Function\(/, /serviceWorker/, /document\.write\(/, /document\.cookie/, /\bfetch\(/, /XMLHttpRequest/];
  for (const f of fichiers) for (const r of interdits) assert.doesNotMatch(sansCommentaires(lire(f)), r, f);
});

test('chaque bibliothèque a sa licence', () => {
  const licences = lire('lib/LICENCES.txt');
  for (const nom of ['preact', 'htm', 'pdf-lib', 'fontkit', 'pdf']) assert.ok(licences.toLowerCase().includes(nom), nom);
  assert.ok(lire('polices/LICENCE-OFL.txt').includes('SIL OPEN FONT LICENSE'));
});

lancer();
