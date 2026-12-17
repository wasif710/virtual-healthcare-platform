import test from 'node:test';
import assert from 'node:assert/strict';
import { symptomPresentation } from '../src/services/symptomPresentation.js';
import { evaluateSymptoms, EMERGENCY, activeQuestions } from '../src/services/symptomEngine.js';
import { specialtyOptions } from '../src/services/symptomDoctorService.js';
import { assessmentSchema } from '../src/routes/symptomRoutes.js';
function ordinary(symptoms=['nose','throat']) { return {age:30,days:1,severity:'mild',symptoms,flags:Object.fromEntries(EMERGENCY.map(f=>[f.code,'no'])),answers:Object.fromEntries(activeQuestions(symptoms).map(q=>[q.code,'no']))}; }
test('Mild ordinary symptoms receive calm routine presentation',()=>{
 const input=ordinary(), result=evaluateSymptoms(input), snapshot=JSON.stringify(result);
 const view=symptomPresentation(result,input);
 assert.equal(result.level,'guidance');assert.equal(view.category,'routine');assert.equal(view.tone,'review');assert.doesNotMatch(view.action,/emergency|same-day|today/i);assert.equal(JSON.stringify(result),snapshot);
});
test('Age-only review keeps advice timing but avoids emergency-looking warning',()=>{
 const input=ordinary();input.age=70; const result=evaluateSymptoms(input),view=symptomPresentation(result,input);
 assert.equal(result.level,'urgent');assert.equal(view.tone,'review');assert.match(view.action,/today/);
});
test('Concerning non-emergency answers retain same-day advice and reasons',()=>{
 const input=ordinary();input.answers.breathless='yes';const result=evaluateSymptoms(input),view=symptomPresentation(result,input);
 assert.equal(view.category,'urgent');assert.equal(view.tone,'urgent');assert.match(view.action,/today/);assert.ok(result.matchedRules.includes('follow-up:breathless'));
});
for(const flag of EMERGENCY) test(`No existing emergency warning is suppressed: ${flag.code}`,()=>{
 const input=ordinary();input.flags[flag.code]='yes'; const result=evaluateSymptoms(input),view=symptomPresentation(result,input);
 assert.equal(view.tone,'emergency');assert.equal(view.action,result.action);
 if(flag.code==='chest')assert.equal(view.focus,'Possible heart attack signs');
 if(flag.code==='breathing')assert.equal(view.focus,'Severe breathing difficulty');
});
for(const context of ['cancer-concern','cancer-diagnosed'])test(`${context} is self-reported, suggests oncology, and never invents an emergency`,()=>{
 const input={...ordinary(),careContext:context},result=evaluateSymptoms(input),view=symptomPresentation(result,input);
 assert.equal(result.level,'guidance');assert.equal(view.category,'review');assert.equal(view.focus,'Cancer-related concern');assert.match(view.action,/does not identify or rule out cancer/);assert.equal(specialtyOptions(input)[0],'oncology');
 assert.ok(assessmentSchema.safeParse({...input,creationKey:'6a9b3a01-82a4-4b36-8e0c-6aa482523f09',consent:true}).success);
});
test('Cancer context cannot override new emergency signs',()=>{
 const input={...ordinary(),careContext:'cancer-diagnosed'};input.flags.stroke='yes';const view=symptomPresentation(evaluateSymptoms(input),input);assert.equal(view.tone,'emergency');assert.equal(view.focus,'Emergency signs reported');
});
test('Legacy unknown urgent rules remain urgent rather than silently downgraded',()=>{
 const result={level:'urgent',matchedRules:['legacy:unknown'],action:'Original advice'};assert.equal(symptomPresentation(result).category,'urgent');
});
