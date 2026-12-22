import test from 'node:test';
import assert from 'node:assert/strict';
import {spellingSuggestion,splitSkills,detectSkills,suggestedSkills,sameSkillKey} from '../src/radar-skills.js';
import {terms,researchRequest,jobSources,profileSummary,validateProfile,scoreJob} from '../src/radar-core.js';
import {normalizePreferences} from '../scripts/radar.mjs';

const base={name:'Engineering',roles:'Working student',urls:jobSources[0]};
test('Job Radar recognises misspellings but keeps custom text until approved',()=>{
 for(const term of ['piton','phyton','pyhton','Pythn'])assert.equal(spellingSuggestion(term),'Python');
 assert.equal(spellingSuggestion('Exel'),'Excel');
 for(const term of ['Python','CAD','ECG','custom FDM board','C#','Embedded Systems','Almanca','Robotics'])assert.equal(spellingSuggestion(term),'');
 assert.ok(suggestedSkills('py',[]).includes('Python'));
 assert.ok(!suggestedSkills('py',['python']).includes('Python'));
 assert.deepEqual(terms('Python;SQL, python\n Embedded Systems'),['Python','SQL','Embedded Systems']);
 assert.deepEqual(splitSkills('Python Excel MATLAB'),['Python','Excel','MATLAB']);
 assert.deepEqual(splitSkills('piton Excel'),['piton','Excel']);
 assert.deepEqual(splitSkills('Machine Learning C++ SQL'),['Machine Learning','C++','SQL']);
 assert.deepEqual(splitSkills('Physics lab assistant'),['Physics lab assistant']);
});
test('CV vocabulary keeps literal evidence separate from job discovery synonyms',()=>{
 const found=detectSkills('test@python.org https://github.com/julia/robotics\nSkills: JavaScript, GitHub, C++, C#, SQL, SQL, Excel, MS Excel, Robotik, Matlab, SolidWorks, Medizintechnik, Deutsch, Gömülü Sistemler');
 for(const skill of ['JavaScript','GitHub','C++','C#','SQL','Excel','Robotics','MATLAB','SolidWorks','Medical Technology','German','Embedded Systems'])assert.ok(found.includes(skill),skill);
 for(const absent of ['Java','C','Git','Python','Julia','Automation','Firmware','SQL Server'])assert.ok(!found.includes(absent),absent);
 assert.equal(found.filter(x=>x==='Excel').length,1);
 assert.deepEqual(detectSkills('Excellent presentation. Stable general results.'),[]);
 assert.equal(sameSkillKey('Medizintechnik'),sameSkillKey('Medikal teknoloji'));
});
test('Empty controls do not penalise a listing. Several locations, modes and job types allow alternatives',()=>{
 const job={title:'Working student',description:'Hands-on MATLAB · Homeoffice',location:'Aachen'};
 const simple=validateProfile(base);
 assert.equal(scoreJob(job,simple).percent,100);
 const richer=validateProfile({...base,roles:'Praktikum, Working student',location:'Berlin, Aachen',modes:'Remote, Hybrid',radius:'25',required:'MATLAB'});
 assert.equal(scoreJob(job,richer).percent,100);
 assert.deepEqual(scoreJob(job,richer).uncertain,[]);
 assert.match(profileSummary(richer),/25 km/);
 assert.equal(validateProfile({...base,location:' ',radius:'50'}).radius,'');
 assert.equal(scoreJob(job,{...richer,required:'Python'}).band,'Check details');
 assert.equal(scoreJob(job,{...richer,exclude:'MATLAB'}).band,'Excluded');
 assert.equal(scoreJob({...job,description:'JavaScript'},{required:'Java'}).percent,0);
});
test('Manual and scheduled requests carry the same preferences without CV or draft information',()=>{
 const fields={...base,roles:'Werkstudent',required:'Python',preferred:'Robotik',interests:'Yazılım',location:'Aachen',modes:'Hybrid',radius:'50',cv:'PRIVATE',pending:{skills:'PRIVATE'}};
 const exported=normalizePreferences({deviceId:'dev1',profiles:[{id:'p',revision:'a',fields}]}).profiles[0].fields;
 const request=researchRequest(exported,'2026-12-17');
 const {profile,hints}=JSON.parse(request.content);
 assert.deepEqual(profile,validateProfile(fields));
 assert.equal(profile.modes,'Hybrid');assert.equal(profile.radius,'50');
 assert.ok(hints.some(x=>x.related.includes('softwareentwicklung')));
 assert.doesNotMatch(request.content,/PRIVATE/);
 assert.throws(()=>validateProfile({...base,notes:'x'.repeat(1501)}));
 assert.throws(()=>validateProfile({...base,roles:'',location:'Berlin',modes:'Remote'}));
});
