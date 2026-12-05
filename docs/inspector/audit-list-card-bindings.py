"""Read-only audit of exported CCT324/REL325 snapshots and exact current list roots.
Never classifies a note by an old line number, title similarity, or guessed CCT meaning.
"""
import json,sys
from pathlib import Path
D=Path(sys.argv[1] if len(sys.argv)>1 else '/tmp/card-audit')
rows=json.loads((D/'notes.json').read_text());rels=json.loads((D/'relations.json').read_text());inventory=json.loads((D/'inventory.json').read_text());idx={str(r['_ID']):r for r in rows}
positions=[]
for r in rows:
 for b in json.loads(r.get('a59') or '{}').get('inspectorBindings',[]):positions.append((r,b,b.get('source',{})))
report=[]
for x in inventory:
 if '/inspector/' in x['file']:continue
 matches=[(r,b) for r,b,s in positions if s.get('file')==x['file'] and (s.get('digest')==x['digest'] or (s.get('digest')==x['lineDigest'] and s.get('line')==x['line'] and (('|'+x['tag']+'|') in b['key'])))]
 desc={str(r['_ID']):r for r,b in matches if r.get('a67')=='a57'}; logic={str(r['_ID']):r for r,b in matches if r.get('a67') in ['a55','a59']}
 for d in desc:
  for parent,edges in rels.items():
   if idx.get(str(parent),{}).get('a67') in ['a55','a59'] and any(str(e['child_object_id'])==d and 'b58' in str(e.get('meta')) for e in edges):logic[str(parent)]=idx[str(parent)]
  for e in rels.get(d,[]):
   other=str(e['child_object_id'])
   if idx.get(other,{}).get('a67') in ['a55','a59'] and 'b58' in str(e.get('meta')):logic[other]=idx[other]
 card=x['tag'] in ['Card','article','BookingCard','ContentCard','MySharedTaskCard','SubgroupCard','MedDoseCard','QuizCard','AnswerCard','HoverCard','CommentItem','MessageBubble','SortableRow'] or (x['tag'] in ['div','button','li','Link'] and any(k in x['code'] for k in ['rounded','border','card','shadow']))
 report.append({k:x[k] for k in ['file','line','endLine','tag','list','explicitId','digest']}|{'cardCandidate':card,'descriptionNotes':[{'id':i,'title':r['a55']} for i,r in desc.items()],'logicNotes':[{'id':i,'title':r['a55']} for i,r in logic.items()],'status':'exact-description-with-logic' if desc and logic else 'needs-card-scope-or-position-review'})
summary={'allRepeatedRootsOutsideInspector':len(report),'candidateRoots':sum(x['cardCandidate'] for x in report),'candidateExactDescriptionAndLogic':sum(x['cardCandidate'] and x['status']=='exact-description-with-logic' for x in report),'candidateNeedsReview':sum(x['cardCandidate'] and x['status']!='exact-description-with-logic' for x in report),'notesRead':len(rows),'noteCreation':3,'newNoteIds':['11707','11708','11709'],'relationRepairReadback':'71 initial links plus 11 further card links; overlap deduplicated in per-note results','limits':['Map-root inventory includes selectors, static prose and loading cards; it is not a count of all real record-card types.','Source-only audit is not whole-App page-by-page visual verification.','Unmatched current fingerprints do not prove a missing independent note; existing notes must be reviewed before creation.','Draftbit has not been inspected.']}
out={'date':'2026-12-05','summary':summary,'roots':report};Path('docs/inspector/list-card-audit-2026-12-05.json').write_text(json.dumps(out,ensure_ascii=False,indent=2));print(json.dumps(summary,ensure_ascii=False))
