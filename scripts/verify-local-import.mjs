// Explicit operator smoke, AFTER separately authorized deployment. No update,
// restart, new credentials, arbitrary URL or owner XML access. Public fixture.
import {readFile} from 'node:fs/promises';
import {verifyImportRpc} from './import-rpc-smoke.mjs';
try{
 if(process.argv.length!==2)throw Error('INVALID_ARGUMENTS');
 const raw=(await readFile(new URL('../workspace/secrets/mcp-authorization.txt',import.meta.url),'ascii')).trim();
 if(!/^Bearer [A-Za-z0-9_-]{32,}$/.test(raw))throw Error('INVALID_EXISTING_TOKEN');
 const bytes=await readFile(new URL('../vendor/pob-mcp/tests/fixtures/occ-vortex.xml',import.meta.url));
 const result=await verifyImportRpc({port:8765,token:raw.slice(7),bytes});
 console.log(JSON.stringify({status:'LOCAL_IMPORT_RPC_PASSED',adapter_revision:result.adapter_revision,
  source_sha256:result.imported.source_sha256,measurement_runtime:result.imported.measurement_runtime,
  gui_parity:'UNVERIFIED',chatgpt_plugin:'UNVERIFIED'}));
}catch{
 // No token, raw XML, paths, build names or error stack printed.
 console.error('LOCAL_IMPORT_RPC_FAILED: check enabled tools, existing token, server revision and local gateway readiness');
 process.exitCode=1;
}
