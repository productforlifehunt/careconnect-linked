"""Label every element as 动态读写元素 (reads/writes stored data) or 静态读写元素 (fixed/local only). API content writes only."""
import sys,re,json,collections
sys.path.insert(0,'.')
from fill import notes,meta,api
DYN=re.compile(r'CCT\s?\d|REL\s?\d|Woo|Dokan|wp-json|接口|服务器|数据库|Cloud|存储桶|bucket|AI|写入(?!.*状态值)|读取(?!硬编码)|上传|提交|保存|同步',re.I)
def plain(t): return re.sub(r'<[^>]+>','',t or '')
def isdyn(t): return bool(DYN.search(plain(t)))
R=notes(True)
ours=[i for i in json.load(open('audit-ours.json')) if i in R]
lk=lambda i:str(R[i].get('a66')).lower()=='true'
EL={i:isdyn(R[i].get('a56')) for i in ours if R[i].get('a67')=='a57'}
if __name__=='__main__':
 c=collections.Counter(EL.values());print('dyn/static',c,'locked',sum(lk(i) for i in EL))
 import random;random.seed(3)
 for i in random.sample([i for i,v in EL.items() if not v],12): print('S',i,R[i]['a55'],'|',plain(R[i]['a56'])[:160].replace('\n','⏎'))
 for i in random.sample([i for i,v in EL.items() if v],6): print('D',i,R[i]['a55'],'|',DYN.search(plain(R[i]['a56'])).group())
