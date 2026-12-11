import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { loadKnowledge, build, root } from './build.mjs';
import { search } from './query.mjs';

const kb = await loadKnowledge();

test('generated chapters and index correspond to the canonical knowledge', async () => {
  assert.equal((await build({check:true})).cards, kb.cards.length);
});

test('uncertain mechanics retain their full qualification and sources', () => {
  const item=search(kb,{id:'omen.putrefaction'}).results[0];
  assert.equal(item.applicability,'unresolved');
  assert.ok(item.version_note.length && item.unknowns.length && item.probability.note.length);
  assert.deepEqual(item.sources.map(s=>s.id),item.source_ids);
  assert.ok(item.sources.every(s=>s.url.startsWith('https:')&&s.checked_at&&s.notes));
});

test('historical operations remain visible with their warning', () => {
  const result=search(kb,{query:'рекомбинация',limit:10});
  const item=result.results.find(c=>c.id==='system.recombinator-status');
  assert.ok(item);
  assert.equal(item.applicability,'legacy');
  assert.ok(item.version_note);
});

test('exact English mechanic name ranks above a route mentioning it', () => {
  assert.equal(search(kb,{query:'Omen of Light',limit:1}).results[0].id,'omen.light');
});

test('Russian alias and English name reach the same relevant mechanic', () => {
  const russian=search(kb,{query:'анойнт',limit:5}).results.map(c=>c.id);
  const english=search(kb,{query:'Amulet Instilling',limit:5}).results.map(c=>c.id);
  assert.ok(russian.includes('liquid.instill-amulet'));
  assert.equal(english[0],'liquid.instill-amulet');
});

test('unknown ID and unrelated words return no invented card', () => {
  assert.deepEqual(search(kb,{id:'unknown.not-a-mechanic'}).results,[]);
  assert.deepEqual(search(kb,{query:'zxqvnotamechanic92398'}).results,[]);
});

test('result bounds and invalid requests are enforced', () => {
  assert.ok(search(kb,{query:'crafted',limit:2}).results.length<=2);
  for (const input of [{query:'craft',limit:0},{query:'craft',limit:11},{query:'craft',limit:1.5},{query:'x'},{query:'x'.repeat(241)},{query:'как можно'},{query:'craft',id:'a'},{}]) {
    assert.throws(()=>search(kb,input));
  }
});

test('lookup leaves canonical files byte-for-byte unchanged', async () => {
  const before=await Promise.all(kb.sections.map(s=>readFile(join(root,s.file),'utf8')));
  search(kb,{query:'Socket-bound',limit:5});
  search(kb,{id:'flux.conversion'});
  const after=await Promise.all(kb.sections.map(s=>readFile(join(root,s.file),'utf8')));
  assert.deepEqual(after,before);
});

test('all guide card anchors and local document links resolve', async () => {
  for (const filename of ['GUIDE.md','INDEX.md','RETRIEVAL.md','COVERAGE.md','README.md']) {
    const body=await readFile(join(root,filename),'utf8');
    for (const match of body.matchAll(/\]\(([^)]+)\)/g)) {
      const url=match[1];
      if (/^https?:/.test(url)) continue;
      const [file,fragment]=url.split('#');
      const target=await readFile(join(root,file),'utf8');
      if(fragment) {
        const headings=[...target.matchAll(/^#{1,6} (.+)$/gm)].map(m=>m[1].toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu,'').replaceAll(' ','-'));
        assert.ok(headings.includes(fragment),`${filename}: ${url}`);
      }
    }
  }
});

test('coverage map routes every claimed family to existing cards', async () => {
  const coverage=JSON.parse(await readFile(join(root,'coverage.json'),'utf8'));
  const ids=new Set(kb.cards.map(c=>c.id));
  const routed=[];
  for(const family of coverage.families) {
    assert.ok(family.card_ids.length, family.id);
    for(const id of family.card_ids) assert.ok(ids.has(id),`${family.id}: ${id}`);
    routed.push(...family.card_ids);
  }
  assert.equal(new Set(routed).size,routed.length,'a card is assigned to more than one family');
  assert.deepEqual(routed.sort(),[...ids].sort(),'every canonical card must be routed');
});
