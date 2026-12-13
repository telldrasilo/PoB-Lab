// SPDX-License-Identifier: GPL-3.0-only
import {createHash} from 'node:crypto';
import {deflateSync} from 'node:zlib';
import {PRIMARY} from './primary-profile.mjs';
import {CURRENT_SOURCE_PROFILE} from './build-lab-plan.mjs';
import {decodePob2ImportForIdentity,decodePob2Import, MAX_IMPORT_INPUT_BYTES} from './import-build.mjs';
import {MIGRATION_1_0_PROFILE} from './migration-1_0-profile.mjs';

export const experimentProfile = CURRENT_SOURCE_PROFILE;
export const EXPERIMENT = 'pob_experiment_poe2_build';
export const EXPERIMENT_WIRE_LIMIT = 65_536;
export const EXPERIMENT_XML_LIMIT = 768 * 1024;
export const EXPERIMENT_REPLY_LIMIT = 1024 * 1024;

const integer = (minimum, maximum) => ({type:'integer', minimum, maximum});
const token = {type:'string', pattern:'^[A-Za-z][A-Za-z0-9_]{0,95}$'};
const boolean = {type:'boolean'};
const fixed = constValue => ({const: constValue});
const enumeration = (...values) => ({enum:values});
const boundedArray = (items, minItems, maxItems) => ({type:'array',items,minItems,maxItems});
const shape = (properties, required = Object.keys(properties)) =>
 ({type:'object',additionalProperties:false,required,properties});
const group = integer(1,128);
const nodeId = integer(1,65_535);
const element = enumeration('cold','fire','lightning','chaos');
const scenario = shape({
 leeching:boolean,
 minionsInPresence:integer(0,20),
 enemyPenetration:shape({element:enumeration('cold','fire','lightning'),value:integer(0,100)}),
 resistancePenalty:shape({element,value:integer(0,100)}),
 maximumResistancePenalty:shape({element,value:integer(0,100)}),
},[]);
const operation = (type, fields) => shape({type:fixed(type), ...fields});
const slot = enumeration('Helmet','Body Armour','Gloves','Boots','Belt','Amulet','Ring 1','Ring 2','Ring 3');
const operations = boundedArray({oneOf:[
 operation('toggleSupport',{group,skillId:token,enabled:boolean}),
 operation('setGemLevel',{group,skillId:token,level:integer(1,20)}),
 operation('removePassive',{nodeId}),
 operation('replaceAscendancy',{nodeId,replacementId:nodeId}),
 operation('setItemResistance',{slot,element,from:integer(1,100),to:integer(1,100)}),
]},0,4);
const action = shape({
 sourceGroup:group,skillId:token,weaponSet:integer(1,2),
 skillPart:integer(1,32),statSet:integer(1,32),
},['sourceGroup','skillId','weaponSet']);
const scenarios = boundedArray(scenario,1,4);
const exportScenario = integer(1,4);
const boundedInput = {type:'string',minLength:1,maxLength:MAX_IMPORT_INPUT_BYTES};
const toolSchema = shape({
 version:fixed(1),game:fixed('poe2'),profileId:fixed(experimentProfile.id),
 input:boundedInput,format:enumeration('xml','code'),action,operations,scenarios,exportScenario,
},['version','game','profileId','input','format','action','operations','scenarios']);
export const experimentTool = {
 name:EXPERIMENT,
 description:'Compare a supported imported PoE 2 build and one edited variant under the same static conditions. An optional private PoB code requires a fresh-process reimport. Does not save or modify the source.',
 inputSchema:toolSchema,
};
export const primaryExperimentSchema=shape({...toolSchema.properties,profileId:fixed(PRIMARY.id)},toolSchema.required.filter(k=>k!=="profileId"));
export const validPrimaryExperiment=args=>admits(args,primaryExperimentSchema);
const migrationSchema=shape({
 ...toolSchema.properties,profileId:fixed(MIGRATION_1_0_PROFILE.id),
 action:shape({sourceGroup:group,skillId:token,weaponSet:integer(1,2)}),
 operations:boundedArray({oneOf:[operation('setGemLevel',{group,skillId:token,level:integer(1,20)}),
  operation('toggleSupport',{group,skillId:fixed('SupportRapidCastingPlayer'),enabled:boolean})]},1,1),
 scenarios:boundedArray(shape({}),1,1),exportScenario:fixed(1),
},toolSchema.required);
export const migrationExperimentTool={...experimentTool,inputSchema:{type:'object',oneOf:[toolSchema,migrationSchema]}};
export const validMigrationExperimentArguments=args=>admits(args,migrationSchema)&&
 args.action.sourceGroup===args.operations[0].group&&(args.operations[0].type==='toggleSupport'?
  args.action.skillId!==args.operations[0].skillId:args.action.skillId===args.operations[0].skillId);
export const rangerRequirements=Object.freeze(['normal-crude-bow','LightningArrowPlayer-level-1','LightningArrowPlayer-level-2']);
export const migrationDesignSchema=shape({
 profileId:fixed(MIGRATION_1_0_PROFILE.id),briefId:fixed('ranger-lightning-arrow-campaign'),
 available:{...boundedArray(enumeration(...rangerRequirements),0,rangerRequirements.length),uniqueItems:true},
});
export const validMigrationDesignArguments=args=>matches(args,migrationDesignSchema)&&new Set(args.available).size===args.available.length;
const wireSchema = shape({
 version:fixed(1), game:fixed('poe2'),profileId:fixed(experimentProfile.id),
 input:boundedInput,format:fixed('code'),action,operations,scenarios,exportScenario,
 phase:enumeration('capture','verify'),
},[...toolSchema.required,'phase']);

export const record = value => value !== null && typeof value === 'object' &&
 !Array.isArray(value) && [null,Object.prototype].includes(Object.getPrototypeOf(value));
export const digest = value => createHash('sha256').update(value,'utf8').digest('hex');
export const isDigest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
export const fail = code => {throw Error('POE2_EXPERIMENT_' + code);};

// The same bounded schema drives the local MCP candidate and request admission.
function matches(value, schema) {
 if (Object.hasOwn(schema,'const')) return value === schema.const;
 if (schema.enum) return schema.enum.includes(value);
 if (schema.oneOf) return schema.oneOf.filter(variant=>matches(value,variant)).length === 1;
 if (schema.type === 'integer') return Number.isSafeInteger(value) && value >= schema.minimum && value <= schema.maximum;
 if (schema.type === 'boolean') return typeof value === 'boolean';
 if (schema.type === 'string') return typeof value === 'string' &&
  (schema.pattern ? new RegExp(schema.pattern).test(value) :
   Buffer.byteLength(value,'utf8') >= schema.minLength && Buffer.byteLength(value,'utf8') <= schema.maxLength);
 if (schema.type === 'array') return Array.isArray(value) && value.length >= schema.minItems &&
  value.length <= schema.maxItems && Array.from(value).every(member=>matches(member,schema.items));
 return record(value) && schema.required.every(key=>Object.hasOwn(value,key)) &&
  Object.keys(value).every(key=>Object.hasOwn(schema.properties,key) && matches(value[key],schema.properties[key]));
}
function admits(value, schema) {
 return matches(value,schema) && (value.exportScenario === undefined || value.exportScenario <= value.scenarios.length);
}
export const validExperimentArguments = args => admits(args,toolSchema);
export function decodeExperimentSource(input, format) {
 const decoded = decodePob2Import(input,format);
 if (decoded.expected.treeVersion !== experimentProfile.treeVersion || decoded.expected.activeSpec !== 1 ||
     Buffer.byteLength(decoded.xml) > EXPERIMENT_XML_LIMIT) fail('UNSUPPORTED_SOURCE');
 return decoded;
}
export function decodeExperimentTrial(bytes) {
 if (!Buffer.isBuffer(bytes) || bytes.length < 1 || bytes.length > EXPERIMENT_WIRE_LIMIT) fail('WIRE');
 let trial;
 try {trial = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}
 catch {fail('WIRE');}
 if (!admits(trial,wireSchema) || (trial.phase==='verify' && (trial.operations.length!==0 ||
      trial.scenarios.length!==1 || Object.keys(trial.scenarios[0]).length!==0 || trial.exportScenario!==undefined))) fail('WIRE');
 return trial;
}
export function validPrimaryPlan(plan){
 const schema=shape({...primaryExperimentSchema.properties,input:{type:'string',minLength:1,maxLength:EXPERIMENT_XML_LIMIT},phase:enumeration("capture","verify")},[...toolSchema.required,"phase"]);
 return admits(plan,schema)&&plan.format==="xml"&&(plan.phase==="capture"||(!plan.operations.length&&plan.scenarios.length===1&&!Object.keys(plan.scenarios[0]).length&&plan.exportScenario===undefined));
}
export function experimentCode(xml,primary=false) {
 const code = deflateSync(Buffer.from(xml,'utf8')).toString('base64url');
 if (Buffer.byteLength(code)>MAX_IMPORT_INPUT_BYTES ||
     (primary?decodePob2ImportForIdentity(code,'code',PRIMARY):decodeExperimentSource(code,'code')).xml!==xml) fail('EXPORT_FORMAT');
 return code;
}
export function experimentTrial(request, code, operations, scenarios, exportScenario, phase='capture') {
 const {version,game,profileId,action} = request;
 const wire = Buffer.from(JSON.stringify({version,game,profileId,input:code,format:'code',
  action,operations,scenarios,exportScenario,phase}),'utf8');
 decodeExperimentTrial(wire);
 return wire;
}
