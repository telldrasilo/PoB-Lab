// SPDX-License-Identifier: GPL-3.0-only
import {join} from 'node:path';
import {runInspectionChild} from './inspect-process.mjs';
import {decodeExperimentSource,decodeExperimentTrial,EXPERIMENT_WIRE_LIMIT} from './build-experiment-contract.mjs';
import {parseExperimentReply} from './build-experiment-result.mjs';

// All execution configuration is fixed by the namespace or by a local
// public-fixture qualification runner, outside the request contract.
export async function runExperimentWorker(input,{executable,project,cwd,env,timeoutMs}) {
 const {format,input:code,action,operations,scenarios,exportScenario,phase} = decodeExperimentTrial(input);
 const source = decodeExperimentSource(code,format);
 const body = Buffer.from(JSON.stringify({
  xml:source.xml,action,operations,scenarios,exportScenario,phase,
 }), 'utf8');
 const reply = await runInspectionChild(executable,[join(project,'research','poe2','build-experiment-worker.lua')],{
  cwd,env,timeoutMs,input:body,inputLimit:2*1024*1024,buildLabDiagnostics:true,
 });
 parseExperimentReply(reply);
 return reply;
}

export async function readExperimentInput(stream) {
 const chunks = [];
 let size = 0;
 for await (const chunk of stream) {
  size += chunk.length;
  if (size > EXPERIMENT_WIRE_LIMIT) throw Error('POE2_EXPERIMENT_WIRE');
  chunks.push(chunk);
 }
 return Buffer.concat(chunks,size);
}
