// SPDX-License-Identifier: GPL-3.0-only
// Independent fixture-only check for the old Python serializer's numeric XML
// references. It invokes the pinned corpus driver and probe for a published
// matrix row. The product never accepts or launches these diagnostic inputs.
import {strict as assert} from 'node:assert';
import {execFileSync} from 'node:child_process';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {runInspectionChild} from './inspect-process.mjs';
import {corpusRevision} from './build-experiment-qualification.mjs';

export async function prepareHistoricalControl({project,work,executable,cwd,env}) {
 const directory='research/build-encyclopedia/analyses/tools';
 const blob=name=>execFileSync('git',['--no-replace-objects','show',corpusRevision+':'+directory+'/'+name],{cwd:project,encoding:'utf8'});
 const python=join(work,'public-reference.py'),probe=join(work,'public-reference.lua');
 const driver=blob('native_cycles.py');
 await writeFile(python,driver+String.raw`
def reference_stdin():
    import re
    packet=json.load(sys.stdin)
    original=packet["xml"]
    if packet["preserveWhitespace"]:
        # ElementTree normalizes literals at parse time too. Protect only
        # attribute values before parsing, then restore them in its output.
        tokens=re.compile(r'''(?s)<!--.*?-->|<!\[CDATA\[.*?\]\]>|<[A-Za-z][A-Za-z0-9]*(?:[^<>"']|"[^"]*"|'[^']*')*>''')
        attributes=re.compile(r'''=(?:"[^"]*"|'[^']*')''')
        def protect(token):
            text=token[0]
            if text.startswith("<!"): return text
            return attributes.sub(lambda a:a[0].replace("\n","&#10;").replace("\t","&#09;").replace("\r","&#13;"),text)
        original=tokens.sub(protect,original)
    xml,nodes=make_candidate(packet["case"],ET.fromstring(original),packet["controls"])
    if packet["preserveWhitespace"]:
        xml=(xml.replace(b"&#10;",b"\n").replace(b"&#09;",b"\t").replace(b"&#13;",b"\r"))
    sys.stdout.buffer.write(xml)
`);
 // Leave the old calculation and projection unchanged. Replace only the
 // historical sandbox's two literal file names with local trusted transport.
 let lua=blob('native_cycles.lua');
 assert.equal(lua.split('/project/research/poe2/headless-bootstrap.lua').length,2);
 assert.equal(lua.split("assert(io.open('/input/input.xml', 'rb'))").length,2);
 lua=lua.replace("'/project/research/poe2/headless-bootstrap.lua'","os.getenv('POB2_TEST_BOOTSTRAP')")
  .replace("assert(io.open('/input/input.xml', 'rb'))","io.stdin");
 await writeFile(probe,lua);
 const compose=String.raw`
import runpy,sys
runpy.run_path(sys.argv[1])['reference_stdin']()
`;
 return async ({xml,id,controls,preserveWhitespace})=>{
  const input=execFileSync('python',['-I','-B','-c',compose,python],{
   cwd:work,input:JSON.stringify({xml,case:id,controls,preserveWhitespace}),timeout:10000,maxBuffer:1024*1024,
  });
  const result=await runInspectionChild(executable,[probe],{
   cwd,env:{...env,POB2_TEST_BOOTSTRAP:join(project,'research','poe2','headless-bootstrap.lua')},
   input,inputLimit:1024*1024,
  });
  const prefix='ENCYCLOPEDIA_CYCLE_V1\t';
  const records=result.split(/\r?\n/).filter(row=>row.startsWith(prefix));
  assert.equal(records.length,1,'historical native result');
  return JSON.parse(records[0].slice(prefix.length));
 };
}
