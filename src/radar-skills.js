import {normalize} from './core.js';

// Exact aliases are safe for local CV extraction. Related disciplines are
// search hints only and never get assigned to the person as skills.
const families = [
 'Python|Python 3|Python3','JavaScript|ECMAScript|Java Script','TypeScript','Java','C++','C#|C Sharp','Objective-C','Kotlin','Swift',
 'R programming|R language','Rust','Golang','PHP','Scala','Julia','Perl','Dart','Bash','PowerShell','VBA','MATLAB','Simulink',
 'SQL','MySQL','PostgreSQL|Postgres','SQLite','MongoDB','Redis','Oracle Database','NoSQL',
 'HTML|HTML5','CSS|CSS3','Sass','React|React.js|ReactJS','React Native','Node.js|NodeJS','Next.js|NextJS','Vue.js|VueJS',
 'Angular','Spring Boot','Django','FastAPI','Flask','REST API|REST APIs|RESTful API','GraphQL','Flutter','ASP.NET','Unity','Unreal Engine',
 'Docker','Kubernetes|K8s','Git','GitLab','GitHub','Jenkins','CI/CD','DevOps','Linux','Ubuntu','AWS|Amazon Web Services',
 'Azure|Microsoft Azure','Google Cloud|GCP','Terraform','Ansible','Cybersecurity|IT Sicherheit|Siber güvenlik',
 'Machine Learning|Maschinelles Lernen|Makine öğrenmesi','Deep Learning|Derin öğrenme','Data Science|Veri bilimi',
 'Data Analysis|Data Analytics|Datenanalyse|Veri analizi','Statistics|Statistik|İstatistik','Computer Vision|Bildverarbeitung|Görüntü işleme',
 'Artificial Intelligence|Künstliche Intelligenz|Yapay zeka','Natural Language Processing|NLP','TensorFlow','PyTorch','Keras',
 'scikit-learn','NumPy','pandas','Matplotlib','Jupyter','OpenCV','Tableau','Power BI|PowerBI','SPSS','LaTeX',
 'Robotics|Robotik|Robotik sistemler','Automation|Automatisierung|Otomasyon','Mechatronics|Mechatronik|Mekatronik',
 'Embedded Systems|Embedded|Eingebettete Systeme|Gömülü sistemler','Microcontrollers|Mikrocontroller|Microcontroller|Mikrodenetleyici',
 'Control Systems|Regelungstechnik|Kontrol sistemleri','Signal Processing|Signalverarbeitung|Sinyal işleme','Firmware','Arduino',
 'Raspberry Pi','ESP32','STM32','FPGA','VHDL','Verilog','ROS|Robot Operating System','ROS 2|ROS2','IoT|Internet of Things',
 'Sensors|Sensorik|Sensörler','PCB Design|PCB Layout|Leiterplattenentwurf','PCB','KiCad','Altium Designer','LTspice','LabVIEW',
 'Electrical Engineering|Elektrotechnik|Elektrik mühendisliği','Electronics|Elektronik','Mechanical Engineering|Maschinenbau|Makine mühendisliği',
 'Medical Technology|Medical devices|MedTech|Medizintechnik|Tıbbi teknoloji|Medikal teknoloji','Biomedical Engineering|Biomedizintechnik|Biyomedikal mühendisliği',
 'Software Development|Softwareentwicklung|Yazılım|Yazılım geliştirme','Software Engineering|Yazılım mühendisliği','PLC|SPS','TIA Portal','Siemens S7',
 'CAD','AutoCAD','SolidWorks','CATIA','Creo','Autodesk Inventor','Fusion 360','Siemens NX','ANSYS','COMSOL','CNC',
 '3D Printing|3D Druck|3D baskı','Prototyping|Prototypenbau|Prototipleme','FEM|Finite Element Analysis','Quality Management|Qualitätsmanagement|Kalite yönetimi',
 'ISO 13485','ISO 9001','GMP','Excel|MS Excel|Microsoft Excel','PowerPoint','Microsoft Word|MS Word','Microsoft Office|MS Office','Outlook',
 'SAP','SAP S/4HANA','ERP','Salesforce','Accounting|Buchhaltung|Muhasebe','Business Development','Supply Chain Management','Logistics|Logistik|Lojistik',
 'Marketing','SEO','Social Media','Customer Service|Kundenservice|Müşteri hizmetleri','Sales|Vertrieb|Satış','UX Design','UI Design',
 'Photoshop','InDesign','Illustrator','Figma','Canva','Blender','Scrum','Agile','Jira','Confluence','Kanban','Project Management|Projektmanagement|Proje yönetimi',
 'Teamwork|Teamfähigkeit|Takım çalışması','Communication|Kommunikation|İletişim','Problem Solving|Problemlösung|Problem çözme',
 'English|Englisch|İngilizce','German|Deutsch|Almanca','Turkish|Türkisch|Türkçe','French|Französisch|Fransızca'
].map(line=>line.split('|'));

export const skillKey=value=>normalize(value).replaceAll('ß','ss').replace(/[^a-z0-9+#]+/g,' ').trim();
const byName=new Map();
for(const group of families)for(const term of group)byName.set(skillKey(term),group);
export const skillGroup=term=>byName.get(skillKey(term));
export const sameSkillKey=term=>skillKey(skillGroup(term)?.[0]||term)||normalize(term).trim();
const compact=value=>skillKey(value).replaceAll(' ','');
const known=families.map(([label])=>[label,compact(label)]);

export function detectSkills(text){
 const plain=String(text||'').replace(/\b(?:https?:\/\/|www\.)\S+|\S+@\S+/gi,' ');
 const normalized=' '+skillKey(plain)+' ';
 const result=families.filter(group=>group.some(term=>normalized.includes(' '+skillKey(term)+' '))).map(([label])=>label);
 // A standalone letter is only a skill in a recognizable programming list.
 if (/(?:\b(?:languages|sprachen|dilleri)\s*[:–-]\s*|(?:Python|Java|C\+\+|C#|MATLAB)\s*[,/;]\s*)C(?=$|[\s,/;])|\bC\s*[,/;]\s*(?:C\+\+|C#|Python|Java\b)/im.test(plain)) result.push('C');
 if (/(?:\b(?:languages|sprachen|dilleri)\s*[:–-]\s*|(?:Python|SQL|MATLAB)\s*[,/;]\s*)R(?=$|[\s,/;])|\bR\s*[,/;]\s*(?:SQL|Python|MATLAB)/m.test(plain)) result.push('R');
 return result;
}

// Adjacent transpositions count as one keystroke. Never replace a custom
// keyword without an explicit decision, especially short acronyms like CAD.
function editDistance(a,b){
 let twoBack,previous=Array.from({length:b.length+1},(_,i)=>i);
 for(let i=1;i<=a.length;i++){
  const row=[i];
  for(let j=1;j<=b.length;j++){
   row[j]=Math.min(previous[j]+1,row[j-1]+1,previous[j-1]+Number(a[i-1]!==b[j-1]));
   if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])row[j]=Math.min(row[j],twoBack[j-2]+1);
  }
  twoBack=previous;previous=row;
 }
 return previous[b.length];
}
export function spellingSuggestion(value){
 const key=compact(value);
 if(key.length<4||key.length>42||skillGroup(value))return '';
 if(['piton','pyton','pithon','phyton','payton','pyhton'].includes(key))return 'Python';
 const limit=key.length>7?2:1;
 let best=limit+1,answer='';
 for(const [label,candidate] of known){
  if(Math.abs(candidate.length-key.length)>limit||candidate[0]!==key[0]||candidate.length<4)continue;
  const distance=editDistance(key,candidate);
  if(distance<best){best=distance;answer=label;}
  else if(distance===best)answer='';
 }
 return answer;
}

export function splitSkills(input){
 const value=input.trim().replace(/\s+/g,' '),words=value.split(' ');
 if(words.length<2||words.length>60||skillGroup(value))return [value];
 const result=[];
 for(let i=0;i<words.length;){
  let j=Math.min(i+5,words.length);
  for(;j>i;j--){
   const piece=words.slice(i,j).join(' ');
   if(skillGroup(piece)||['C','R'].includes(piece)||(j===i+1&&spellingSuggestion(piece))){result.push(piece);break;}
  }
  if(j===i)return [value];
  i=j;
 }
 return result;
}

export function suggestedSkills(prefix,selected){
 const filter=compact(prefix);
 const options=filter?families.filter(group=>group.some(name=>compact(name).startsWith(filter))).map(group=>group[0]):
  ['Python','Excel','MATLAB','C++','SolidWorks','Arduino','CAD','SQL','Git','Robotics','Embedded Systems','German','English'];
 const used=new Set(selected.map(sameSkillKey));
 return options.filter(name=>!used.has(sameSkillKey(name))).slice(0,filter?5:7);
}
