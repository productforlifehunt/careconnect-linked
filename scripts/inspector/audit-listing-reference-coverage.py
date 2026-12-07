"""Read-only explicit map-root inventory and REL325 reference audit. No AI calls or writes."""
import collections,json,re,sys
from pathlib import Path
D=Path(sys.argv[1] if len(sys.argv)>1 else '/tmp/browser/listing-grid')
idx={str(n['_ID']):n for n in json.loads((D/'notes.json').read_text())}
rels=json.loads((D/'relations.json').read_text());roots=json.loads((D/'inventory.json').read_text())
# Complete manual classification of record and derived-record rows in this revision.
record_spec='''components/ai/AICompanionChat.tsx 740
components/ai/AICompanionChatDialog.tsx 192
components/ai/CareTipContextPicker.tsx 503 581 710 781
components/booking/BookingThreadDialog.tsx 135
components/care/LocationCard.tsx 837 920 956 1008 1273 1353
components/care-circle/GroupDialogs.tsx 264 291
components/care-circle/SubgroupCard.tsx 184
components/care-circle/VisibilityPicker.tsx 124 146
components/care-circle/tabs/AnnouncementsTab.tsx 85
components/care-circle/tabs/CalendarTab.tsx 163
components/care-circle/tabs/CaredOnesTab.tsx 31
components/care-circle/tabs/GalleryTab.tsx 102
components/care-circle/tabs/GroupLocationTab.tsx 43
components/care-circle/tabs/HomeTab.tsx 85 144
components/care-circle/tabs/InviteMembersTab.tsx 144 202 238 293 320
components/care-circle/tabs/MemberGroupsTab.tsx 74
components/care-circle/tabs/MembersTab.tsx 38
components/care-circle/tabs/MessagesTab.tsx 39
components/care-circle/tabs/TasksTab.tsx 280 312 397 485
components/care-circle/tabs/WishesTab.tsx 54
components/cared-ones/CarePlanCard.tsx 91
components/cared-ones/CheckInCard.tsx 90 527 621 639 673 692
components/cared-ones/DocumentsCard.tsx 111
components/cared-ones/EmergencyCard.tsx 145
components/cared-ones/FamilyVoiceCard.tsx 203
components/cared-ones/InformationCardCard.tsx 203 388 596
components/cared-ones/MedicineCard.tsx 93 247 599 968 997 1025
components/cared-ones/NotesCard.tsx 83
components/cared-ones/TipsCard.tsx 64
components/cared-ones/VisitLogCard.tsx 89
components/challenged/ContentHub.tsx 173
components/challenged/DailyTimeline.tsx 272
components/challenged/StudyNotesPanel.tsx 150 190
components/comments/CommentsSection.tsx 227 365
components/consultation/CarePlanDocRoom.tsx 46
components/dashboard/AISmartBriefing.tsx 69 87
components/provider/PayoutAccountsCard.tsx 289
components/settings/WhoCaresForMePanel.tsx 93
components/shared/MediaAttachments.tsx 69 107
pages/Articles.tsx 175
pages/Bookings.tsx 239 248
pages/CareCircle.tsx 450
pages/CareFacilityProfile.tsx 347 423 436 448 469 482
pages/CaredOnes.tsx 185 218
pages/CaregiverProfile.tsx 476 496 746
pages/Cart.tsx 107 138
pages/Community.tsx 282
pages/Dashboard.tsx 299 363 430 510
pages/Favorites.tsx 41
pages/FindCaredOnes.tsx 41 77
pages/GPSTracking.tsx 710 1004 1114 1156
pages/Inbox.tsx 251
pages/Index.tsx 224
pages/Messages.tsx 300 421 494
pages/Notifications.tsx 76 111
pages/ProviderDashboard.tsx 194 229 278 309 395
pages/SearchResults.tsx 328 362
pages/SharedInformationCard.tsx 118
pages/TasksNeedingHelp.tsx 188 309 339 397
pages/esm/EsmDailyLog.tsx 31
pages/esm/EsmEntries.tsx 87
pages/esm/EsmToday.tsx 88
pages/progress/ParticipantOverview.tsx 33
pages/researcher/InterviewsPanel.tsx 84
pages/researcher/ResearcherApp.tsx 213 234'''
static_spec='''pages/Resources.tsx 246 328 442 625
pages/AICompanion.tsx 77 101
pages/TrustSafety.tsx 28 36
pages/HowItWorks.tsx 27
components/care-circle/tabs/GroupHelpTab.tsx 45
pages/esm/EsmHelp.tsx 22'''
def parse(spec):return {(a[0],int(line)) for row in spec.splitlines() if (a:=row.split()) for line in a[1:]}
record=parse(record_spec);static=parse(static_spec)
override_spec='''components/ai/AICompanionChat.tsx 740 12093
components/ai/CareTipContextPicker.tsx 503 12094
components/care-circle/tabs/InviteMembersTab.tsx 238 12095
pages/CareFacilityProfile.tsx 469 12096
pages/CaredOnes.tsx 185 12097
pages/GPSTracking.tsx 1156 12098
pages/Resources.tsx 246 12099
pages/Resources.tsx 328 12100
pages/progress/ParticipantOverview.tsx 33 12101
components/cared-ones/CarePlanCard.tsx 91 10538
components/cared-ones/EmergencyCard.tsx 145 10539
components/cared-ones/TipsCard.tsx 64 10580
components/cared-ones/NotesCard.tsx 83 10582
components/cared-ones/DocumentsCard.tsx 111 12092
components/challenged/StudyNotesPanel.tsx 150 11843
pages/Bookings.tsx 239 2806
pages/Bookings.tsx 248 2806
pages/Cart.tsx 107 4737
pages/Community.tsx 282 4844
pages/Favorites.tsx 41 5151'''
overrides={(a[0],int(a[1])):a[2] for row in override_spec.splitlines() if (a:=row.split())}
ownsites={'challenged','carecnc','notchsafety','esm_survey','researcher','admin','datamodel','progress','consent','sick'}
files={x['file'] for x in roots}
def metadata(n):
 try:return json.loads(n.get('a59') or '{}')
 except (ValueError,TypeError):return {}
def bindings(n):return metadata(n).get('inspectorBindings',[])
def scope(n):
 bs=bindings(n);keys=[b.get('key','') for b in bs];known=set(re.findall(r'__site=([\w-]+)',' '.join(keys)))
 known.update(k[5:].removesuffix('-all') for k in keys if k.startswith('site|'))
 if known and not known&ownsites:return False
 return bool(known&ownsites) or n['_ID'] in set(overrides.values()) or (not known and any((b.get('source') or {}).get('file') in files for b in bs))
scoped={i for i,n in idx.items() if scope(n)}
for _ in range(3):
 for p,es in rels.items():
  if p in scoped:
   scoped.update(str(e['child_object_id']) for e in es if str(e['child_object_id']) in idx and not bindings(idx[str(e['child_object_id'])]))
pos=[(i,b,b.get('source') or {}) for i in scoped for b in bindings(idx[i])]
def types(e):
 a=(e.get('meta') or {}).get('a55',[]);return a if isinstance(a,list) else re.findall(r'b5[678]',str(a))
edges={(p,str(e['child_object_id'])):types(e) for p,es in rels.items() for e in es}
report=[]
for x in roots:
 key=(x['file'],x['line']);kind='record-or-derived-row' if key in record else 'fixed-local-content-card' if key in static else 'not-record-card'
 reason='Record row, record selector, attachment, or record-derived statistic; semantic review must distinguish these.' if key in record else 'Fixed/local curriculum or fixed prose, not a database record listing.' if key in static else 'Internal inspector, options/tabs, local form rows, text/decoration, loading placeholder or navigation.'
 matches={i for i,b,s in pos if s.get('file')==x['file'] and s.get('digest') in [x['digest'],x['lineDigest']] and idx[i].get('a67') in ['a57','a61']}
 ids=[overrides[key]] if key in overrides else sorted(matches,key=int)
 entry={k:x[k] for k in ['file','line','endLine','tag','list','digest']};entry.update(classification=kind,reason=reason,noteIds=ids)
 if key in record|static:
  entry['identityStatus']='resolved-candidate' if len(ids)==1 else 'needs-identity-review'
  entry['notes']=[{'id':i,'title':idx[i]['a55'],'category':idx[i]['a67'],'bodyLength':len(idx[i]['a56']),'parents':[p for p,c in edges if c==i and 'b58' in edges[p,c] and p in scoped]} for i in ids]
 report.append(entry)
cardids={i for x in report if x['classification']=='record-or-derived-row' for i in x['noteIds']};refs=[]
for p in sorted(scoped,key=int):
 n=idx[p];body=n.get('a56') or '';skip_until=0
 for match in re.finditer(r'#(\d+)(?!\d)',body):
  if match.start()<skip_until:continue
  c=match[1];target=idx.get(c)
  if not target:continue
  expected='#'+c+'('+target['a55']+')';valid=body[match.start():].startswith(expected)
  if valid:skip_until=match.start()+len(expected)
  if c not in cardids or c==p:continue
  # A title copied immediately before the explicit "见 #ID(full title)" is a label, not a second citation.
  suffix=body[match.end():];label_only=bool(re.match(r'\s*(?:见|#'+c+r'\()',suffix))
  if label_only:continue
  refs.append({'parent':p,'parentTitle':n['a55'],'parentCategory':n['a67'],'card':c,'cardTitle':target['a55'],'offset':match.start(),'fullTitle':valid,'relationTypes':edges.get((p,c),[]),'b58':'b58' in edges.get((p,c),[]),'locked':str(n.get('a66')).lower() in ['true','1']})
out={'project':'c85459d8-8acf-4fc5-a8e4-d5448f6ae818','revision':'e86f0721','notesRead':len(idx),'scopedNotes':len(scoped),'roots':report,'references':refs,'summary':{'allMapRoots':len(roots),'classification':dict(collections.Counter(x['classification'] for x in report)),'identity':dict(collections.Counter(x.get('identityStatus') for x in report if x['classification']=='record-or-derived-row')),'distinctCandidateNotes':len(cardids),'referenceOccurrences':len(refs),'missingB58':sum(not x['b58'] for x in refs),'badFullTitles':sum(not x['fullTitle'] for x in refs)},'limits':['128 record/derived-row positions include selectors and statistics; they are not 128 proven distinct listing-grid designs.','An identity match is not a semantic pass; several existing notes describe different objects or fabricated tables.','The map scan does not cover non-map renderers or prove every original route visually checked.','Draftbit and publication are not verified.']}
Path('docs/inspector/listing-grid-complete-root-audit-2026-12-07.json').write_text(json.dumps(out,ensure_ascii=False,indent=2))
(D/'card-ids.json').write_text(json.dumps(sorted(cardids,key=int)))
print(json.dumps(out['summary'],ensure_ascii=False,indent=2))
