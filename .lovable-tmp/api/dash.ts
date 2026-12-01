import { linkNotes, readRelatedNotes } from "@/lib/inspector-notes.server";
const ids="3848,10762,4015,6424,5033,6453,6196,4022,6232,4977,3834,3842,3843,3833,3835,3847,3856,3852,3862,6346,5018,3811,3825,3814,3821,3819,6260,3823,5012,3817,3815,3816,3810,4005,4004,4010,4007,4009,4017,4014,6873,6874,6875,6879,6231,6426,4994,4996,5000,4997,5001,4999,6466,5004,5011,5005,5014,4030,4021,4027,4019".split(",");
const have=new Set((await readRelatedNotes("6413")).filter(n=>n.side==="child").map(n=>n.id));
let added=0;
for(const id of ids){ if(have.has(id)) continue; await linkNotes("6413",id,undefined,{a55:["b58"]}); added++; }
const after=(await readRelatedNotes("6413")).filter(n=>n.side==="child");
console.log("added",added,"total children",after.length,"missing",ids.filter(i=>!after.some(n=>n.id===i)).join(","));
