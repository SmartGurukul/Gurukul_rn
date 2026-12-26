# Today's staff check-ins for the demo school (local backend only). Run after seed.py.
import os,sys,time,datetime
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
sys.argv=[sys.argv[0]]
import seed
from seed import api,otp_login,state
seed.ensure_school()
admin=otp_login('9999900001');state['_admin_token']=admin
emps={e['name']:e['id'] for e in seed.items(api('GET','/api/v1/employees'))}
print(list(emps))
for ph in ['9999900002','9999900005','9999900009']:
    tok=otp_login(ph)
    try:
        n=api('GET','/api/v1/staff-attendance/self-mark/nonce',token=tok)
    except Exception as e: n={}
    body={'latitude':23.17662,'longitude':75.78855,'accuracy':11.0,'mocked':False,'fixTimestamp':int(time.time()*1000),'platform':'android'}
    if isinstance(n,dict) and n.get('nonce'): body['nonce']=n['nonce']
    try: print(ph,'self-mark',api('POST','/api/v1/staff-attendance/self-mark',body,token=tok).get('status'))
    except Exception as e: print(ph,'FAIL',str(e)[:200])
recs=[{'employeeId':emps[n],'status':'PRESENT'} for n in ['Mrs. Anita Sharma','Manish Agrawal','Ramesh Yadav']]+[{'employeeId':emps['Suresh Patel'],'status':'ABSENT','remarks':'Medical leave'}]
print(api('POST','/api/v1/staff-attendance',{'date':datetime.date.today().isoformat(),'markedByEmployeeId':emps['Mrs. Anita Sharma'],'records':recs},token=admin) and 'admin-marked 3')
