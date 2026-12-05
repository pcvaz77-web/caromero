import test from 'node:test';
import assert from 'node:assert/strict';
import {examAccessForUser} from '../supabase/functions/generate-siap-ai-draft/exam-access.mjs';
function adminFor({account='active',member='active',school='active',subscription='active',examEnabled=true,reason=null,secondSchool=false,expires=null,legacy=null}={}){
 const rows={platform_account_access:account?{user_id:'user-1',status:account}:null,school_members:member?[{user_id:'user-1',school_id:'school-1',status:member},...(secondSchool?[{user_id:'user-1',school_id:'school-2',status:'active'}]:[])]:[],schools:school?[{id:'school-1',status:school},...(secondSchool?[{id:'school-2',status:'active'}]:[])]:[],school_subscriptions:subscription?[{school_id:'school-1',status:subscription,grant_expires_at:expires},...(secondSchool?[{school_id:'school-2',status:'active',grant_expires_at:null}]:[])]:[],school_regular_exam_settings:[{school_id:'school-1',enabled:examEnabled,disabled_reason:reason},...(secondSchool?[{school_id:'school-2',enabled:false,disabled_reason:null}]:[])],siap_exam_access_grants:null};
 return {from(name){const filters=[];const read=()=>{let data=rows[name];if(Array.isArray(data))data=data.filter(row=>filters.every(([column,value])=>row[column]===value));else if(data&&filters.some(([column,value])=>data[column]!==value))data=null;return {data,error:null};};const query={select(){return this;},eq(column,value){filters.push([column,value]);return this;},in(){return this;},maybeSingle:async()=>read(),then(resolve,reject){return Promise.resolve(read()).then(resolve,reject);}};return query;},rpc:async()=>({data:legacy,error:null})};
}
test('acesso ativo ao Carômetro inclui correção sem crédito',async()=>{
 assert.deepEqual(await examAccessForUser(adminFor(),'user-1'),{active:true,expiresAt:null,status:'carometro'});
});
test('escola suspensa ou assinatura vencida não liberam nova sessão',async()=>{
 assert.equal((await examAccessForUser(adminFor({school:'suspended'}),'user-1')).active,false);
 assert.equal((await examAccessForUser(adminFor({expires:'2020-01-01T00:00:00Z'}),'user-1')).active,false);
});
test('escola sem liberação do proprietário não recebe correção incluída',async()=>{
 assert.equal((await examAccessForUser(adminFor({examEnabled:false}),'user-1')).status,'school_disabled');
 assert.equal((await examAccessForUser(adminFor({examEnabled:false,reason:'payment'}),'user-1')).status,'school_suspended_payment');
 assert.equal((await examAccessForUser(adminFor({subscription:'suspended',examEnabled:false,reason:'payment'}),'user-1')).status,'school_suspended_payment');
 assert.equal((await examAccessForUser(adminFor({expires:'2020-01-01T00:00:00Z',examEnabled:false,reason:'payment'}),'user-1')).status,'school_suspended_payment');
 assert.equal((await examAccessForUser(adminFor({account:null,examEnabled:false,reason:'payment'}),'user-1')).status,'school_suspended_payment');
 assert.equal((await examAccessForUser(adminFor({examEnabled:false,reason:'other'}),'user-1')).status,'school_disabled');
 const paid={active:true,status:'subscription',expiresAt:'2027-01-01T00:00:00Z'};
 assert.deepEqual(await examAccessForUser(adminFor({examEnabled:false,reason:'payment',legacy:paid}),'user-1'),paid);
});
test('conta de duas escolas não usa a liberação de uma na escola bloqueada',async()=>{
 assert.equal((await examAccessForUser(adminFor({secondSchool:true}),'user-1')).active,false);
});
test('acesso legado já comprado continua válido',async()=>{
 const legacy={active:true,status:'credits',credits:1};
 assert.deepEqual(await examAccessForUser(adminFor({account:null,legacy}),'user-1'),legacy);
});
test('cliente externo conserva a concessão individual e o aviso genérico',async()=>{
 const paid={active:true,status:'subscription',expiresAt:'2027-01-01T00:00:00Z'};
 assert.deepEqual(await examAccessForUser(adminFor({account:null,member:null,legacy:paid}),'user-1'),paid);
 assert.equal((await examAccessForUser(adminFor({account:null,member:null}),'user-1')).status,'not_granted');
});
