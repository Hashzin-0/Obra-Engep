import assert from 'node:assert/strict';
import {test} from 'node:test';
import {changeVisualMode,parseVisualPreference,visualEnabled} from './visualExperience';

test('novos visitantes recebem Completo, preferências Leve não carregam enfeites',()=>{
  const fresh=parseVisualPreference(null);
  assert.equal(fresh.mode,'full');
  assert.equal(visualEnabled(fresh,'house3d'),true);
  assert.equal(visualEnabled(fresh,'opticalGlass'),true);
  const light=parseVisualPreference('{"version":1,"mode":"light","overrides":{}}');
  assert.equal(visualEnabled(light,'house3d'),false);
  assert.equal(visualEnabled(light,'opticalGlass'),false);
});
test('Equilibrado mantém 3D opcional, sem câmera dramática nem refração',()=>{
  const middle=parseVisualPreference('{"version":1,"mode":"balanced","overrides":{}}');
  assert.equal(visualEnabled(middle,'house3d'),true);
  assert.equal(visualEnabled(middle,'cinematicIntro'),false);
  assert.equal(visualEnabled(middle,'opticalGlass'),false);
});
test('opt-ins e opt-outs explícitos prevalecem; informações inválidas são descartadas',()=>{
  const pref=parseVisualPreference('{"version":1,"mode":"light","overrides":{"house3d":true,"cursor":false,"opticalGlass":"1","unknown":true}}');
  assert.deepEqual(pref.overrides,{house3d:true,cursor:false});
  assert.equal(visualEnabled({...pref,mode:'full'},'cursor'),false);
  assert.equal(visualEnabled(pref,'house3d'),true);
  assert.equal(parseVisualPreference('{"version":3,"mode":"light"}').mode,'full');
  assert.equal(parseVisualPreference('{"version":1,"mode":"unsafe"}').mode,'full');
});

test('trocar para Leve abandona opt-ins de outro modo e mantém opt-outs explícitos',()=>{
  const full=parseVisualPreference('{"version":1,"mode":"full","overrides":{"house3d":true,"opticalGlass":true,"cursor":false}}');
  const light=changeVisualMode(full,'light');
  assert.deepEqual(light.overrides,{cursor:false});
  assert.equal(visualEnabled(light,'house3d'),false);
  assert.equal(visualEnabled(light,'opticalGlass'),false);
  assert.equal(visualEnabled(changeVisualMode(light,'full'),'cursor'),false);
  const personalized={...light,overrides:{...light.overrides,house3d:true}};
  assert.equal(visualEnabled(changeVisualMode(personalized,'light'),'house3d'),true);
});
