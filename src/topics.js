const banks={
 'Science':['Can a city run entirely on renewable energy?','What do the microorganisms around us do?','How do we assess the reliability of a study?','Why does water dissolve some substances but not others?'],
 'Culture':['How does food reflect the history of a society?','How does a place shape its music?','How do public spaces shape daily life?','How can translation preserve cultural meaning?'],
 'Date':['How did the spread of an invention change daily life?','How can two sources describe one historical event differently?','What did trade routes carry between cultures?','How do museums choose to tell stories of the past?'],
 'Technology':['How do local and cloud storage differ?','How does a sensor turn a physical event into a number?','How can we verify an AI answer?','Why does repairability matter?'],
 'Music':['How do notes relate within a chord?','How do rhythm and meter differ?','How does interpretation change a song?','How does string length affect pitch?']
};
export function suggestTopic(subject='',difficulty='Easy'){
 const area=Object.keys(banks).find(x=>x.toLocaleLowerCase('tr').includes(subject.toLocaleLowerCase('tr')) && subject.trim()) || (!subject.trim()?Object.keys(banks)[Math.floor(Math.random()*Object.keys(banks).length)]:subject.trim());
 const items=banks[area];let question=items?items[Math.floor(Math.random()*items.length)]:`${area} — choose a concept and explore how it is used every day.`;
 if(['Orta','Medium'].includes(difficulty))question+=' Compare two examples or approaches.';
 if(['Zor','Hard'].includes(difficulty))question+=' Consider opposing views, evidence and uncertainties.';
 return {area,question};
}
