// Small offline reader over the canonical files. It never performs a craft.
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadKnowledge } from './build.mjs';

const normalize = s => s.normalize('NFKC').toLocaleLowerCase('ru').replaceAll('ё','е').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const stops = new Set(['как','что','мне','для','это','или','при','можно','нужно','могу','ли','на','по','из','не','the','of','to','can','how','a','an','is','with']);

export function search(kb, { query, id, limit=5 } = {}) {
  if (!Number.isInteger(limit) || limit<1 || limit>10) throw new Error('limit must be an integer from 1 to 10');
  if ((typeof query === 'string') === (typeof id === 'string')) throw new Error('Provide exactly one of query or id');
  let hits;
  if (id !== undefined) {
    if (!id.trim() || id.length>160) throw new Error('Invalid card id');
    hits = kb.cards.filter(c => c.id === id).map(c => ({card:c,score:1}));
  } else {
    if (query.trim().length<2 || query.length>240) throw new Error('query must have 2 to 240 characters');
    const terms = [...new Set(normalize(query).split(' ').filter(t => t.length>1 && !stops.has(t)))];
    if (!terms.length) throw new Error('query has no searchable terms');
    const phrase=normalize(query);
    hits=kb.cards.map(card=>{
      const titles=[card.id,card.title_ru,card.title_en].map(normalize);
      const aliases=card.aliases.map(normalize);
      const name=[...titles,...aliases].join(' ');
      const tags=normalize(card.tags.join(' '));
      const body=normalize([card.summary,...card.effect,...card.requires,...card.risks,...card.interactions,...card.unknowns].join(' '));
      let matched=0,score=0;
      for(const t of terms) { const value=name.includes(t)?12:tags.includes(t)?8:body.includes(t)?2:0; if(value) matched++; score+=value; }
      if (titles.includes(phrase)) score+=200;
      else if (aliases.includes(phrase)) score+=120;
      else if (name.includes(phrase)) score+=60;
      score += matched===terms.length ? 20 : 0;
      return {card,score,matched};
    }).filter(h=>h.matched>0).sort((a,b)=>b.score-a.score||a.card.id.localeCompare(b.card.id,'en'));
  }
  return {
    game:'Path of Exile 2', checked_at:'2026-12-11', query:query??null, id:id??null,
    total_matches:hits.length,
    interpretation:'Search relevance is not factual confidence. Read applicability, version_note, unknowns and sources. No game action or probability calculation was performed.',
    results:hits.slice(0,limit).map(({card,score})=>({...card, relevance_score:score, sources:card.source_ids.map(id=>kb.sources.get(id))})),
  };
}

function args(argv) {
  const out={};
  for(let i=0;i<argv.length;i+=2) {
    const key=argv[i];
    if(!['--query','--id','--limit'].includes(key)||argv[i+1]===undefined||Object.hasOwn(out,key.slice(2))) throw new Error('Usage: --query TEXT | --id ID [--limit 1..10]');
    out[key.slice(2)]=key==='--limit'?Number(argv[i+1]):argv[i+1];
  }
  return out;
}

if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  try { console.log(JSON.stringify(search(await loadKnowledge(),args(process.argv.slice(2))),null,2)); }
  catch(e) { console.error(e.message); process.exitCode=2; }
}
