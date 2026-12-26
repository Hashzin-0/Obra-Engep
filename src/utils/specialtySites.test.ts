import test from 'node:test';
import assert from 'node:assert/strict';
import {specialtyHref,specialtySites} from './specialtySites';
test('the hub routes known modules and calculators to exact Obra sites', () => {
  assert.equal(specialtyHref('calculadoras','eletrica'), specialtySites.eletrica.href);
  assert.equal(specialtyHref('calculadoras','potencia_corrente'), specialtySites.eletrica.href);
  assert.equal(specialtyHref('calculadoras','diametro_tubo'), specialtySites.hidraulica.href);
  assert.equal(specialtyHref('estetica'), specialtySites.automotivo.href);
  assert.equal(specialtyHref('projetos'), specialtySites.engenharia.href);
  for (const {href} of Object.values(specialtySites)) assert.match(href, /^https:\/\/obra(?:eletrica|hidraulica|automotivo|engenharia)\.vercel\.app\/$/);
});
test('general calculators and non-Obra routes remain internal', () => {
  assert.equal(specialtyHref('calculadoras'), null);
  assert.equal(specialtyHref('calculadoras','https://example.com/'), null);
  assert.equal(specialtyHref('contratos'), null);
  assert.equal(specialtyHref('manuais'), null);
});
