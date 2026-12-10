'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createRequire}=require('node:module');
const test=require('node:test');
const vm=require('node:vm');
const mobile=path.resolve(__dirname,'..');
const root=path.dirname(mobile);
const ts=createRequire(path.join(mobile,'package.json'))('typescript');
const file=path.join(mobile,'src','utils','paymentRecovery.ts');
const raw=fs.readFileSync(file,'utf8');
const result=ts.transpileModule(raw,{
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},fileName:file,
});
const rules={};
vm.runInThisContext('(function(exports) {\n'+result.outputText+'\n})',{filename:file})(rules);
const P={
  unrestricted:'none',
  held:'reconciliation_required',
  check:'verification_required',
  closed:'closed',
};
function paymentLink(){
  return 'https://test-pay.khalti.com/?pidx=fixture-payment';
}
test('receipt code is the sole affirmative acknowledgement',()=>{
  assert.equal(rules.paymentRestrictionFromResponse(409,{code:'payment_reconciliation_required'}),P.held);
  assert.equal(rules.paymentRestrictionFromResponse(409,{code:'payment_verification_required'}),P.check);
  for(const payload of [undefined,null,{},'409',{detail:'Payment conflict'},{code:'unknown'}]){
    assert.equal(rules.paymentRestrictionFromResponse(409,payload),P.unrestricted);
  }
  for(const status of [undefined,200,400,502,503]){
    assert.equal(rules.paymentRestrictionFromResponse(status,{code:'payment_reconciliation_required'}),P.unrestricted);
  }
});
test('persisted recovery record contains only opaque identity and restrictive hint',()=>{
  const record={transactionUuid:'cb-payment-1',restriction:P.held};
  const json=JSON.stringify([{...record,payment_url:paymentLink(),raw_response:'synthetic proof'}]);
  assert.deepEqual(rules.decodePaymentRecoveries(json),[record]);
  assert.deepEqual(rules.decodePaymentRecoveries(null),[]);
  for(const corrupt of ['{','{}','[null]',JSON.stringify([{...record,transactionUuid:paymentLink()}]),JSON.stringify([{...record,restriction:'paid'}]),JSON.stringify([record,record])]){
    assert.throws(()=>rules.decodePaymentRecoveries(corrupt));
  }
});
test('held confirmation is sticky across delayed pending, timeout, or different conflict',async()=>{
  let constraint=P.unrestricted;
  let resolveStale;
  const stale = new Promise(resolve=>{resolveStale=resolve});
  const inFlight=stale.then(value=>{
    constraint=rules.retainPaymentRestriction(constraint,value);
    return rules.recoveredPaymentActions('khalti',constraint,'initiated');
  });
  constraint=rules.retainPaymentRestriction(constraint,P.held);
  resolveStale(P.unrestricted);
  assert.deepEqual(await inFlight,{canReopen:false,canCancel:false,showPaymentInstructions:false});
  for(const value of [P.unrestricted,P.closed,P.check,P.held]){
    assert.equal(rules.retainPaymentRestriction(constraint,value),P.held);
  }
  assert.equal(rules.retainPaymentRestriction(P.check,P.unrestricted),P.check);
});
test('restore, known holds and verify-only states never offer payment actions',()=>{
  for(const gateway of ['khalti','esewa',undefined]){
    for(const restriction of Object.values(P)){
      assert.deepEqual(rules.recoveredPaymentActions(gateway,restriction,'unknown'),{canReopen:false,canCancel:false,showPaymentInstructions:false});
    }
    for(const restriction of [P.held,P.check,P.closed]){
      assert.deepEqual(rules.recoveredPaymentActions(gateway,restriction,'initiated'),{canReopen:false,canCancel:false,showPaymentInstructions:false});
    }
  }
  assert.deepEqual(rules.recoveredPaymentActions('khalti',P.unrestricted,'initiated'),{canReopen:true,canCancel:true,showPaymentInstructions:true});
  assert.deepEqual(rules.recoveredPaymentActions('esewa',P.unrestricted,'initiated'),{canReopen:false,canCancel:true,showPaymentInstructions:true});
});
test('only a resumable reply with a valid provider URL can reach link handling',()=>{
  const eligible={status:'resumable',payment_url:paymentLink()};
  assert.equal(rules.resumableKhaltiUrl(eligible),paymentLink());
  for(const reply of [
    null,{}, {status:'completed',payment_url:paymentLink()}, {status:'resumable',payment_url:null},
    {status:'resumable',payment_url:'http://test-pay.khalti.com/?pidx=fixture-payment'},
    {status:'resumable',payment_url:'https://user@test-pay.khalti.com/?pidx=fixture-payment'},
    {status:'resumable',payment_url:'javascript:void(0)'},
  ]){
    assert.equal(rules.resumableKhaltiUrl(reply),undefined);
  }
});
test('an old focus, account subtree, or operation cannot handle a delayed result',async()=>{
  const oldOp={};
  const newOp={};
  let complete;
  const inFlight=new Promise(resolve=>{complete=resolve});
  let current={token:oldOp,version:1,mounted:true,focused:true};
  const applied=inFlight.then(()=>{
    return rules.isCurrentPaymentOperation(oldOp,current.token,1,current.version,current.mounted,current.focused);
  });
  assert.equal(rules.isCurrentPaymentOperation(oldOp,oldOp,1,1,true,true),true);
  assert.equal(rules.isCurrentPaymentOperation(oldOp,newOp,1,1,true,true),false);
  assert.equal(rules.isCurrentPaymentOperation(oldOp,oldOp,1,2,true,true),false);
  assert.equal(rules.isCurrentPaymentOperation(oldOp,oldOp,1,1,false,true),false);
  assert.equal(rules.isCurrentPaymentOperation(oldOp,oldOp,1,1,true,false),false);
  current={token:newOp,version:2,mounted:false,focused:false};
  complete();
  assert.equal(await applied,false);
});
test('Khalti link handling enforces exact HTTPS authority',()=>{
  for(const payment_url of [
    'https://pay.khalti.com:443/?pidx=fixture',
    'https://test-pay.khalti.com.invalid/?pidx=fixture',
    'https://example.invalid/?pidx=fixture',
    'https://test-pay.khalti.com@example.invalid/?pidx=fixture',
  ]){
    assert.equal(rules.resumableKhaltiUrl({status:'resumable',payment_url}),undefined);
  }
  assert.equal(rules.resumableKhaltiUrl({status:'resumable',payment_url:'https://pay.khalti.com/?pidx=fixture'}),'https://pay.khalti.com/?pidx=fixture');
});
const cartFile=path.join(mobile,'src','screens','CartScreen.tsx');
const cart=fs.readFileSync(cartFile,'utf8');
const cartAst=ts.createSourceFile(cartFile,cart,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
function findNodes(match){
  const found=[];
  function walk(node){
    if(match(node)) found.push(node);
    ts.forEachChild(node,walk);
  }
  walk(cartAst);
  return found;
}
function ancestors(node){
  const parents=[];
  for(let parent=node.parent;parent;parent=parent.parent) parents.push(parent);
  return parents;
}
test('screen wiring has exactly two provider launch paths with the expected guards',()=>{
  const opens=findNodes(node=>ts.isCallExpression(node)&&node.expression.getText(cartAst)==='Linking.openURL');
  assert.equal(opens.length,2);
  const khalti=opens.find(call=>call.arguments[0].getText(cartAst)==='url');
  const khaltiFn=ancestors(khalti).find(node=>ts.isFunctionDeclaration(node)&&node.name?.text==='openKhaltiPayment');
  assert.ok(khaltiFn);
  const flow=khaltiFn.getText(cartAst);
  assert.ok(flow.indexOf('await resumePayment(')>=0);
  assert.ok(flow.indexOf('resumableKhaltiUrl(response)')>flow.indexOf('await resumePayment('));
  assert.ok(flow.indexOf('Linking.openURL(url)')>flow.indexOf('resumableKhaltiUrl(response)'));
  assert.match(flow,/current\.restriction !== 'none'/);
  assert.match(flow,/AppState\.currentState !== 'active'/);
  const esewa=opens.find(call=>call.arguments[0].getText(cartAst)==='session.payment_url');
  assert.ok(ancestors(esewa).some(node=>ts.isIfStatement(node)&&node.expression.getText(cartAst)==="session.gateway === 'khalti'"&&node.elseStatement));
  assert.match(cart,/await savePaymentRecord\(next\)[\s\S]{0,650}await openKhaltiPayment\(next,/);
});
test('screen wiring separates held acknowledgement and protected recovery actions',()=>{
  assert.match(cart,/wallet-recovery:\$\{user\.id\}/);
  assert.match(cart,/decodePaymentRecoveries\(await AsyncStorage\.getItem\(/);
  assert.match(cart,/await verifyPayment\(payment\.transactionUuid\)/);
  assert.match(cart,/paymentReceiptDisplay\(/);
  assert.match(cart,/t\.cart\.paymentReconciliationInstructions/);
  assert.match(cart,/confirmedReceiptsRef\.current\.has\(record\.transactionUuid\)/);
  assert.match(cart,/accessibilityLiveRegion="polite"/);
  assert.match(cart,/paymentActions\.canReopen/);
  assert.match(cart,/recoveredPaymentActions\([\s\S]{0,180}\.canReopen/);
  assert.match(cart,/onRequestClose=\{closePaymentModal\}/);
  assert.match(cart,/isCurrentPaymentOperation\(/);
});
const unpaid={id:1,payment_method:'khalti',payment_status:'pending',is_paid:false,status:'placed'};
test('only a fresh verified failed unpaid checkout restores cancel, with reopen unavailable',()=>{
  const verification=rules.verifiedPaymentState('failed',[unpaid],'khalti');
  assert.equal(verification,'failed_unpaid');
  assert.deepEqual(rules.recoveredPaymentActions('khalti',P.closed,verification),{canReopen:false,canCancel:true,showPaymentInstructions:false});
  assert.deepEqual(rules.recoveredPaymentActions('khalti',P.closed,'unknown'),{canReopen:false,canCancel:false,showPaymentInstructions:false});
  assert.deepEqual(rules.recoveredPaymentActions('khalti',P.held,verification),{canReopen:false,canCancel:false,showPaymentInstructions:false});
  assert.deepEqual(rules.recoveredPaymentActions('khalti',P.check,verification),{canReopen:false,canCancel:false,showPaymentInstructions:false});
});
test('ambiguous, settled and paid orders never produce failed cancellation eligibility',()=>{
  for(const [status,orders] of [
    ['completed',[unpaid]],['canceled',[unpaid]],['pending',[unpaid]],['failed',[]],
    ['failed',null],['failed',[{...unpaid,is_paid:true}]],
    ['failed',[{...unpaid,payment_status:'paid'}]],
    ['failed',[{...unpaid,payment_method:'cod'}]],
  ]){
    assert.equal(rules.verifiedPaymentState(status,orders,'khalti'),'unknown');
  }
  assert.equal(rules.verifiedPaymentState('initiated',[unpaid],'khalti'),'initiated');
});
test('same-session and last-confirmed receipt presentations keep a no-pay state through refresh failure',()=>{
  assert.equal(rules.paymentReceiptDisplay(P.held,true),'confirmed');
  assert.equal(rules.paymentReceiptDisplay(P.held,false),'last_confirmed');
  assert.equal(rules.paymentReceiptDisplay(P.check,false),'none');
  const cached=rules.decodePaymentRecoveries(JSON.stringify([{transactionUuid:'cb-test-restore',restriction:P.held}]));
  const merged=rules.retainPaymentRestriction(cached[0].restriction,rules.paymentRestrictionFromResponse(502,null));
  assert.equal(rules.paymentReceiptDisplay(merged,false),'last_confirmed');
  assert.equal(rules.paymentReceiptDisplay(merged,true),'confirmed');
  assert.deepEqual(rules.recoveredPaymentActions('khalti',merged,'failed_unpaid'),{canReopen:false,canCancel:false,showPaymentInstructions:false});
});
