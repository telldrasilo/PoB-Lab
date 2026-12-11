// SPDX-License-Identifier: GPL-3.0-only
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

// The fixed design can run capture and three cold reimports in series.
const TOOL_DEADLINES_MS=new Map([
  ['pob_design_poe2_build',90_000],
  // One bounded experiment runs baseline, candidate and optional cold reimport.
  ['pob_experiment_poe2_build',180_000],
]);
const SHARED_BRIDGE='file:///D:/Graphite/plot-architect/site/src/node_local_mcp_stdio_bridge.mjs';

export function createPoe2TunnelFetch(fetchImpl=fetch){
  return (url, options)=>{
    const request=JSON.parse(options.body);
    const deadline=request.method==='tools/call'?TOOL_DEADLINES_MS.get(request.params?.name):undefined;
    if(deadline!==undefined){
      return fetchImpl(url,{...options,signal:AbortSignal.timeout(deadline)});
    }
    return fetchImpl(url,options);
  };
}

if(process.argv[1]&&fileURLToPath(import.meta.url)===resolve(process.argv[1])){
  try{
    const {createLocalMcpStdioBridge}=await import(SHARED_BRIDGE);
    createLocalMcpStdioBridge({
      input:process.stdin,output:process.stdout,
      targetUrl:process.env.GRAPHITE_LOCAL_MCP_URL,
      token:process.env.GRAPHITE_LOCAL_MCP_TOKEN,
      fetchImpl:createPoe2TunnelFetch()
    });
  }catch{
    process.stderr.write('PoE2 MCP bridge could not start\n');
    process.exitCode=1;
  }
}
