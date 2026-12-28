import assert from 'node:assert/strict';
import {test} from 'node:test';
import {houseCut,houseCutFromPointer} from '../components/house/house-scene';

test('split clips outside the stage and at the device edges',()=>{
 for (const width of [370,960]) {
  assert.equal(houseCut(0,width),0);
  assert.equal(houseCut(1,width),width);
  assert.equal(houseCut(.55,width),Math.round(.55*width));
  assert.equal(houseCutFromPointer(width/2+37,37,width),.5);
 }
 assert.equal(houseCutFromPointer(-20,28,450),0);
 assert.equal(houseCutFromPointer(600,28,450),1);
 assert.equal(houseCutFromPointer(10,10,0),.55);
});
