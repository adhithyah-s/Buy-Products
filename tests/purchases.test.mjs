import test from 'node:test';
import assert from 'node:assert/strict';
import {validatePurchase,availableStock,seedListings} from '../lib/domain.ts';
import {validateQualityPdf} from '../lib/quality-reports.ts';
test('purchase quantities permit decimals but reject invalid and excess stock',()=>{
 for(const q of [0,-1,NaN,Infinity,10.01,.001,1.005])assert.ok(validatePurchase(q,10));
 for(const q of [.01,1.25,10])assert.equal(validatePurchase(q,10),null);
 assert.equal(availableStock({...seedListings[0],available_quantity:0}),0);
 assert.equal(availableStock({...seedListings[0],available_quantity:3.25}),3.25);
});
test('quality uploads require PDF signature, extension, MIME and size',async()=>{
 await validateQualityPdf(new File(['%PDF-1.7\nquality report'],'report.pdf',{type:'application/pdf'}));
 for(const f of [new File(['<html>fake</html>'],'fake.pdf',{type:'application/pdf'}),new File(['%PDF-1.7'],'report.txt'),new File(['%PDF-1.7'],'report.pdf',{type:'text/html'}),new File([new Uint8Array(10485761)],'report.pdf',{type:'application/pdf'})])await assert.rejects(validateQualityPdf(f));
});
