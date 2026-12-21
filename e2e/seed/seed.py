#!/usr/bin/env python3
"""Seed a LOCAL Smart Gurukul backend with a made-up demo school ("Sunrise Public School").

LOCAL ONLY: talks to http://localhost:8080 and nothing else. Every person, phone and number below
is invented. Re-runnable: progress is kept in seed_state.json next to this file, keyed by school
id; if that school no longer exists (H2 restarted) the state is discarded and seeding starts over.

    python3 seed.py            # seed (or resume)
    python3 seed.py --fresh    # ignore saved state (only useful right after a backend restart)
"""
import json, os, random, re, sys, time, uuid
from datetime import date, datetime, timedelta, timezone

import requests

BASE = os.environ.get("E2E_API_URL", "http://localhost:8080")
assert BASE.startswith(("http://localhost", "http://127.0.0.1")), "local only: this script writes a whole school"
HERE = os.path.dirname(os.path.abspath(__file__))
STATE_FILE = os.path.join(HERE, "seed_state.json")
LOG_FILE = os.environ.get("E2E_BACKEND_LOG", "backend.log")  # backend stdout (dev sign-up code fallback)
OTP = "123456"  # test-bypass code for 9999900001..9999900009
PW = "Demo@1234"

random.seed(42)
TODAY = date.today()
AY = f"{TODAY.year if TODAY.month >= 4 else TODAY.year - 1}-{str((TODAY.year if TODAY.month >= 4 else TODAY.year - 1) + 1)[2:]}"
AY_START = int(AY[:4])

# ---------------------------------------------------------------- people (all fictional)
PRINCIPAL = ("Mrs. Anita Sharma", "9999900001")
TEACHERS = [  # name, phone, designation
    ("Rajesh Verma", "9999900002", "TGT Mathematics"),
    ("Pooja Joshi", "9999900005", "TGT English"),
    ("Suresh Patel", "9999900008", "TGT Science"),
    ("Kavita Mehta", "9999900009", "TGT Hindi & Social Science"),
]
DRIVER = ("Ramesh Yadav", "9999900004")
ACCOUNTANT = ("Manish Agrawal", "9999900006", "Accountant")
PEON = ("Shyam Lal", "9811100006", "Office Assistant")
PARENT_PHONE = "9999900003"

SUBJECTS = [("HIN", "Hindi"), ("ENG", "English"), ("MATH", "Mathematics"), ("SCI", "Science"), ("SST", "Social Science")]
# subject code -> teacher index
SUBJECT_TEACHER = {"HIN": 3, "ENG": 1, "MATH": 0, "SCI": 2, "SST": 3}
CLASS_TEACHER = {"6": 1, "7": 0, "8": 2}  # class -> teacher index (7A = Rajesh Verma)

BOYS = ["Aditya", "Arjun", "Vivaan", "Kabir", "Ishaan", "Rohan", "Yash", "Harsh", "Dev", "Krishna", "Om",
        "Pranav", "Ansh", "Tanmay", "Rudra", "Ayush", "Lakshya", "Kunal", "Siddharth", "Nikhil", "Vedant"]
GIRLS = ["Ananya", "Saanvi", "Ishita", "Kavya", "Riya", "Meera", "Aditi", "Sneha", "Priya", "Tanvi", "Khushi",
         "Nandini", "Shruti", "Pari", "Avni", "Muskan", "Neha", "Radhika", "Simran", "Vaishnavi", "Jhanvi"]
SURNAMES = ["Sharma", "Verma", "Patel", "Joshi", "Mishra", "Tiwari", "Chouhan", "Rathore", "Malviya", "Pandey",
            "Dubey", "Soni", "Jain", "Agrawal", "Solanki", "Parmar", "Yadav", "Choudhary", "Saxena", "Trivedi"]
FATHERS = ["Ramesh", "Sunil", "Mahesh", "Dinesh", "Rakesh", "Anil", "Vijay", "Sanjay", "Ashok", "Manoj", "Pawan",
           "Mukesh", "Rajendra", "Santosh", "Prakash", "Naresh", "Deepak", "Arvind", "Kamal", "Gopal"]
COLONIES = ["Freeganj", "Nanakheda", "Mahananda Nagar", "Rishi Nagar", "Dewas Road", "Vikram Nagar",
            "Saket Nagar", "Indira Nagar", "Madhav Nagar", "Tower Chowk"]

# ---------------------------------------------------------------- http helpers
S = requests.Session()
state = {}


def log(msg):
    print(msg, flush=True)


def save():
    with open(STATE_FILE, "w") as f:
        json.dump(state, f, indent=1)


class ApiError(Exception):
    def __init__(self, status, body, where):
        super().__init__(f"{where} -> HTTP {status}: {body[:600]}")
        self.status, self.body = status, body


def api(method, path, body=None, token=None, school=True, params=None, headers=None, ok404=False):
    h = {"Content-Type": "application/json"}
    if school and state.get("school_id"):
        h["X-School-Id"] = state["school_id"]
    tok = token if token is not None else state.get("_admin_token")
    if tok:
        h["Authorization"] = f"Bearer {tok}"
    if headers:
        h.update(headers)
    r = S.request(method, BASE + path, json=body, headers=h, params=params, timeout=60)
    if r.status_code == 404 and ok404:
        return None
    if r.status_code >= 400:
        raise ApiError(r.status_code, r.text, f"{method} {path}")
    if not r.content:
        return None
    try:
        j = r.json()
    except ValueError:
        return r.content
    if isinstance(j, dict) and "success" in j and "data" in j:
        return j["data"]
    return j


def items(x):
    """Unwrap a list or a page."""
    if x is None:
        return []
    if isinstance(x, list):
        return x
    for k in ("content", "items", "data", "results"):
        if isinstance(x, dict) and isinstance(x.get(k), list):
            return x[k]
    return []


def step(name):
    """Decorator: run each step once; remembered in state['done']."""
    def deco(fn):
        def run():
            if name in state.setdefault("done", []):
                log(f"[skip] {name}")
                return
            log(f"[....] {name}")
            fn()
            state["done"].append(name)
            save()
            log(f"[ ok ] {name}")
        run.step_name = name
        return run
    return deco


def soft(label, fn, *a, **kw):
    """Call fn; on API error log it and carry on (for nice-to-have data)."""
    try:
        return fn(*a, **kw)
    except ApiError as e:
        log(f"   ! {label}: {e}")
        return None


def otp_login(phone, pick=None):
    """OTP login with the test-bypass code. pick=(ownerType, ownerId) for multi-profile phones."""
    for attempt in range(3):
        try:
            api("POST", "/api/v1/auth/otp/request", {"phone": phone}, token="")
            break
        except ApiError as e:
            if e.status == 429 or "wait a moment" in e.body:
                time.sleep(31)
                continue
            raise
    res = api("POST", "/api/v1/auth/otp/verify", {"phone": phone, "otp": OTP}, token="")
    login = res.get("login") or res
    if res.get("selectionToken") and pick:
        login = api("POST", "/api/v1/auth/otp/select-profile",
                    {"selectionToken": res["selectionToken"], "ownerType": pick[0], "ownerId": pick[1]}, token="")
    return login["token"] if "token" in login else login.get("accessToken")


def school_days(n, before=TODAY):
    """The n school days (Mon-Sat, minus holidays) strictly before `before`, oldest first."""
    hol = set(state.get("holiday_dates", []))
    out, d = [], before - timedelta(days=1)
    while len(out) < n:
        if d.weekday() < 6 and d.isoformat() not in hol:
            out.append(d)
        d -= timedelta(days=1)
    return list(reversed(out))


# ---------------------------------------------------------------- steps
def ensure_school():
    """Register the school through the public sign-up, or reuse the one in state."""
    global state
    if os.path.exists(STATE_FILE) and "--fresh" not in sys.argv:
        state = json.load(open(STATE_FILE))
        sid = state.get("school_id")
        schools = api("GET", "/api/v1/schools", school=False, token="")
        if not any(s["id"] == sid for s in schools):
            log("Saved school not on this backend (restarted?) - starting from scratch")
            state = {}
    if state.get("school_id"):
        log(f"Resuming school {state['school_id']}")
    else:
        schools = api("GET", "/api/v1/schools", school=False, token="")
        if any(s["name"] == "Sunrise Public School" for s in schools):
            sys.exit("Sunrise Public School already exists on this backend but seed_state.json doesn't know it. "
                     "Restart the backend (fresh H2) and run again.")
        name, phone = PRINCIPAL
        marker = os.path.getsize(LOG_FILE) if os.path.exists(LOG_FILE) else 0
        api("POST", "/api/v1/schools/signup/otp/request", {"phone": phone}, school=False, token="")
        code = None
        for _ in range(20):
            time.sleep(0.5)
            with open(LOG_FILE, "rb") as f:
                f.seek(marker)
                m = re.findall(rb"sign-up code for " + phone.encode() + rb" is (\d+)", f.read())
            if m:
                code = m[-1].decode()
                break
        if not code:
            sys.exit("Couldn't read the sign-up code from the backend log " + LOG_FILE)
        ver = api("POST", "/api/v1/schools/signup/otp/verify", {"phone": phone, "otp": code}, school=False, token="")
        reg = api("POST", "/api/v1/schools", {
            "name": "Sunrise Public School", "address": "12, Vidya Marg, Freeganj", "city": "Ujjain",
            "state": "Madhya Pradesh", "pincode": "456010", "contactEmail": "office@sunrise-demo.example",
            "contactPhone": phone, "principalName": name, "principalPhone": phone,
            "principalUsername": "anita.sharma", "principalPassword": PW,
            "signupToken": ver["signupToken"] if "signupToken" in ver else ver.get("token"),
            "latitude": 23.1765, "longitude": 75.7885, "geofenceRadiusMeters": 200,
        }, school=False, token="")
        state = {"school_id": reg["school"]["id"], "principal_id": reg["principal"]["ownerId"], "done": []}
        save()
        log(f"Registered Sunrise Public School: {state['school_id']}")
    lg = api("POST", "/api/v1/auth/login", {"username": "anita.sharma", "password": PW}, token="")
    state["_admin_token"] = lg["token"]


@step("school profile + location")
def s_school():
    sid = state["school_id"]
    cur = api("GET", f"/api/v1/schools/{sid}")
    api("PUT", f"/api/v1/schools/{sid}", {
        "name": "Sunrise Public School", "address": "12, Vidya Marg, Freeganj", "city": "Ujjain",
        "state": "Madhya Pradesh", "pincode": "456010", "contactEmail": "office@sunrise-demo.example",
        "contactPhone": PRINCIPAL[1], "principalName": PRINCIPAL[0], "directorName": "Mr. Vinod Sharma",
        "board": "CBSE", "upiVpaOverride": "sunrisedemo@upi", "bankAccountHolderName": "Sunrise Public School",
        "expectedUpdatedAt": cur.get("updatedAt"),
    })
    api("PUT", f"/api/v1/schools/{sid}/location",
        {"latitude": 23.1765, "longitude": 75.7885, "geofenceRadiusMeters": 200, "allowUnverifiedSelfMark": True})


@step("terms + grading scale + holidays")
def s_terms():
    api("POST", "/api/v1/academic-terms", {"name": "Half-Yearly", "startDate": f"{AY_START}-04-01",
                                           "endDate": f"{AY_START}-09-30", "academicYear": AY})
    api("POST", "/api/v1/academic-terms", {"name": "Annual", "startDate": f"{AY_START}-10-01",
                                           "endDate": f"{AY_START + 1}-03-31", "academicYear": AY})
    api("PUT", "/api/v1/grading-scale", [
        {"minPercentage": 91, "maxPercentage": 100, "label": "A1"}, {"minPercentage": 81, "maxPercentage": 90.99, "label": "A2"},
        {"minPercentage": 71, "maxPercentage": 80.99, "label": "B1"}, {"minPercentage": 61, "maxPercentage": 70.99, "label": "B2"},
        {"minPercentage": 51, "maxPercentage": 60.99, "label": "C1"}, {"minPercentage": 41, "maxPercentage": 50.99, "label": "C2"},
        {"minPercentage": 33, "maxPercentage": 40.99, "label": "D"}, {"minPercentage": 0, "maxPercentage": 32.99, "label": "E"},
    ])
    y = AY_START
    hols = [("Gandhi Jayanti", f"{y}-10-02", "HOLIDAY"), ("Dussehra", f"{y}-10-20", "FESTIVAL"),
            ("Diwali", f"{y}-11-08", "FESTIVAL"), ("Christmas", f"{y}-12-25", "FESTIVAL"),
            ("Winter Break", f"{y}-12-31", "HOLIDAY"), ("Makar Sankranti", f"{y + 1}-01-14", "FESTIVAL"),
            ("Republic Day", f"{y + 1}-01-26", "HOLIDAY"), ("Holi", f"{y + 1}-03-04", "FESTIVAL")]
    state["holiday_dates"] = []
    for n, d, k in hols:
        body = {"name": n, "date": d, "kind": k, "greetingEnabled": k == "FESTIVAL"}
        if k == "FESTIVAL":
            body.update(greetingTitle=f"Happy {n}!", greetingMessage=f"Sunrise Public School wishes you and your family a very happy {n}.")
        if soft(f"holiday {n}", api, "POST", "/api/v1/holidays", body) is not None:
            state["holiday_dates"].append(d)


@step("staff")
def s_staff():
    emps = {}
    join = f"{AY_START - 3}-06-15"
    for i, (n, p, des) in enumerate(TEACHERS):
        e = api("POST", "/api/v1/employees", {"name": n, "designation": des, "joinDate": join, "contactPhone": p,
                                              "contactEmail": f"{n.split()[0].lower()}@sunrise-demo.example",
                                              "dob": f"{1980 + i * 3}-0{i + 3}-1{i}", "bankAccount": f"50100{i}2345678{i}",
                                              "status": "ACTIVE", "employeeType": "TEACHING"})
        emps[f"t{i}"] = e["id"]
        api("POST", f"/api/v1/employees/{e['id']}/credentials",
            {"username": n.split()[0].lower(), "password": PW, "role": "TEACHER"})
    n, p, des = ACCOUNTANT
    e = api("POST", "/api/v1/employees", {"name": n, "designation": des, "joinDate": join, "contactPhone": p,
                                          "status": "ACTIVE", "employeeType": "NON_TEACHING", "bankAccount": "501009988776"})
    emps["accountant"] = e["id"]
    api("POST", f"/api/v1/employees/{e['id']}/credentials", {"username": "manish", "password": PW, "role": "ADMIN"})
    n, p, des = PEON
    e = api("POST", "/api/v1/employees", {"name": n, "designation": des, "joinDate": join, "contactPhone": p,
                                          "status": "ACTIVE", "employeeType": "NON_TEACHING"})
    emps["peon"] = e["id"]
    d = api("POST", "/api/v1/transport/drivers", {"name": DRIVER[0], "phone": DRIVER[1]})
    emps["driver"] = d.get("id") or d.get("employeeId")
    state["emp"] = emps


@step("subjects + classes")
def s_classes():
    subj = {}
    for code, name in SUBJECTS:
        s = api("POST", "/api/v1/subjects", {"code": code, "name": name, "description": f"{name} (CBSE / NCERT)"})
        subj[code] = s["id"]
    state["subj"] = subj
    secs = {}
    for c in ("6", "7", "8"):
        s = api("POST", "/api/v1/class-sections", {"className": c, "section": "A", "academicYear": AY})
        secs[c] = s["id"]
    state["sec"] = secs


@step("curriculum mapping")
def s_curriculum():
    for code, sid in state["subj"].items():
        sug = soft(f"suggestions {code}", api, "GET", f"/api/v1/subjects/{sid}/curriculum-suggestions")
        cand = items(sug) if not isinstance(sug, dict) or "suggestions" not in sug else sug["suggestions"]
        if not cand:
            log(f"   - no curriculum suggestion for {code}")
            continue
        key = cand[0].get("curriculumSubjectKey") or cand[0].get("key")
        soft(f"curriculum {code}", api, "PUT", f"/api/v1/subjects/{sid}/curriculum", {"curriculumSubjectKey": key})


@step("section subjects + class teachers")
def s_section_subjects():
    for c, sec in state["sec"].items():
        for code, sid in state["subj"].items():
            tid = state["emp"][f"t{SUBJECT_TEACHER[code]}"]
            api("POST", f"/api/v1/class-sections/{sec}/subjects", {"subjectId": sid, "teacherId": tid})
        api("PATCH", f"/api/v1/class-sections/{sec}/class-teacher", {"teacherId": state["emp"][f"t{CLASS_TEACHER[c]}"]})


def make_students(c, n):
    out = []
    used = set()
    age = {"6": 11, "7": 12, "8": 13}[c]
    for i in range(n):
        while True:
            g = random.random() < 0.5
            first = random.choice(BOYS if g else GIRLS)
            sur = random.choice(SURNAMES)
            if (first, sur) not in used and sur != "Gupta":
                used.add((first, sur))
                break
        father = random.choice(FATHERS)
        out.append({"name": f"{first} {sur}", "gender": "MALE" if g else "FEMALE",
                    "parentName": f"{father} {sur}", "parentContact": f"98{random.randint(10000000, 99999999)}",
                    "dob": (date(AY_START - age, 1, 1) + timedelta(days=random.randint(0, 360))).isoformat(),
                    "address": f"{random.randint(1, 220)}, {random.choice(COLONIES)}, Ujjain"})
    return out


@step("students")
def s_students():
    adm = f"{AY_START}-04-01"
    plan = {"6": make_students("6", 13), "7": make_students("7", 14), "8": make_students("8", 13)}
    plan["7"].insert(0, {"name": "Aarav Gupta", "gender": "MALE", "parentName": "Neeraj Gupta", "parentContact": PARENT_PHONE,
                         "dob": f"{AY_START - 12}-05-14", "address": "45, Mahananda Nagar, Ujjain"})
    plan["6"].insert(0, {"name": "Diya Gupta", "gender": "FEMALE", "parentName": "Neeraj Gupta", "parentContact": PARENT_PHONE,
                         "dob": f"{AY_START - 11}-08-02", "address": "45, Mahananda Nagar, Ujjain"})
    stu = {}
    for c, lst in plan.items():
        body = [{**s, "classSectionId": state["sec"][c], "admissionDate": adm, "status": "ACTIVE", "category": "General"}
                for s in lst]
        api("POST", "/api/v1/students/bulk", {"students": body})
        got = items(api("GET", f"/api/v1/class-sections/{state['sec'][c]}/students"))
        stu[c] = [{"id": s["id"], "name": s["name"], "roll": s.get("rollNumber")} for s in got]
        log(f"   class {c}A: {len(got)} students")
    state["stu"] = stu
    aarav = next(s for s in stu["7"] if s["name"] == "Aarav Gupta")
    diya = next(s for s in stu["6"] if s["name"] == "Diya Gupta")
    state["aarav"], state["diya"] = aarav["id"], diya["id"]
    soft("aarav credentials", api, "POST", f"/api/v1/students/{aarav['id']}/credentials",
         {"username": "aarav", "password": PW, "role": "STUDENT"})


@step("bell schedule + rooms + timetable")
def s_timetable():
    periods = [(1, "08:00", "08:40", False, "Period 1"), (2, "08:40", "09:20", False, "Period 2"),
               (3, "09:20", "10:00", False, "Period 3"), (4, "10:00", "10:20", True, "Short Break"),
               (5, "10:20", "11:00", False, "Period 4"), (6, "11:00", "11:40", False, "Period 5"),
               (7, "11:40", "12:20", True, "Lunch"), (8, "12:20", "13:00", False, "Period 6"),
               (9, "13:00", "13:40", False, "Period 7")]
    api("PUT", "/api/v1/periods", {"saturdayEnabled": True, "periods": [
        {"periodNumber": n, "startTime": a, "endTime": b, "breakPeriod": br, "label": l} for n, a, b, br, l in periods]})
    rooms = {}
    for n, cap in [("Room 101", 40), ("Room 102", 40), ("Room 103", 40), ("Science Lab", 30), ("Computer Lab", 30)]:
        r = api("POST", "/api/v1/rooms", {"name": n, "capacity": cap, "active": True})
        rooms[n] = r["id"]
    state["rooms"] = rooms
    teach = [n for n, *_ in periods if not _[2]]
    days = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"]
    codes = ["MATH", "ENG", "SCI", "HIN", "SST"]
    home = {"6": "Room 101", "7": "Room 102", "8": "Room 103"}
    busy = {}
    for ci, (c, sec) in enumerate(state["sec"].items()):
        slots = []
        for di, d in enumerate(days):
            for pi, p in enumerate(teach):
                if d == "SATURDAY" and pi >= 4:
                    continue
                # rotate so the same teacher isn't in two sections at once
                for k in range(5):
                    code = codes[(di + pi + ci * 2 + k) % 5]
                    tid = state["emp"][f"t{SUBJECT_TEACHER[code]}"]
                    if (d, p, tid) not in busy:
                        break
                else:
                    continue
                busy[(d, p, tid)] = 1
                room = "Science Lab" if code == "SCI" and di % 2 == 0 and c == "7" else home[c]
                slots.append({"dayOfWeek": d, "periodNumber": p, "subjectId": state["subj"][code], "teacherId": tid,
                              "roomId": rooms[room]})
        r = soft(f"timetable {c}A", api, "PUT", f"/api/v1/class-sections/{sec}/timetable", {"slots": slots})
        log(f"   timetable {c}A: {len(slots)} slots {'saved' if r is not None else 'FAILED'}")


@step("student attendance (last 15 school days)")
def s_attendance():
    days = school_days(15)
    for c, sec in state["sec"].items():
        tid = state["emp"][f"t{CLASS_TEACHER[c]}"]
        studs = state["stu"][c]
        chronic = {studs[3]["id"], studs[7]["id"]} if len(studs) > 7 else set()
        for d in days:
            recs = []
            for s in studs:
                r = random.random()
                bad = 0.18 if s["id"] in chronic else 0.05
                st = "ABSENT" if r < bad else "LATE" if r < bad + 0.04 else "PRESENT"
                if s["id"] == state.get("aarav") and d == days[-4]:
                    st = "ABSENT"
                rec = {"studentId": s["id"], "status": st}
                if st == "ABSENT" and random.random() < 0.5:
                    rec["remarks"] = random.choice(["Fever", "Family function", "Leave applied by parent"])
                recs.append(rec)
            api("POST", f"/api/v1/class-sections/{sec}/attendance", {"date": d.isoformat(), "teacherId": tid, "records": recs})
    log(f"   {len(days)} days: {days[0]} .. {days[-1]}")


@step("staff attendance (last 15 school days)")
def s_staff_att():
    days = school_days(15)
    emps = list(state["emp"].values()) + [state["principal_id"]]
    for d in days:
        recs = []
        for e in emps:
            r = random.random()
            st = "ABSENT" if r < 0.04 else "LATE" if r < 0.10 else "PRESENT"
            recs.append({"employeeId": e, "status": st, **({"remarks": "Casual leave"} if st == "ABSENT" else {})})
        api("POST", "/api/v1/staff-attendance", {"date": d.isoformat(), "markedByEmployeeId": state["principal_id"], "records": recs})


@step("fees")
def s_fees():
    existing = {c["code"]: c["id"] for c in items(api("GET", "/api/v1/fee-categories"))}
    cats = {}
    for code, name in [("TUITION", "Tuition Fee"), ("TRANSPORT", "Transport Fee"), ("EXAM", "Exam Fee")]:
        cats[code] = existing.get(code) or api("POST", "/api/v1/fee-categories", {"code": code, "name": name})["id"]
    state["feecat"] = cats
    amounts = {"6": 18000, "7": 19500, "8": 21000}
    structs = {f["classSectionId"]: f["id"] for f in items(api("GET", "/api/v1/fee-structures"))}
    bills = {}
    for c, sec in state["sec"].items():
        fsid = structs.get(sec) or api("POST", "/api/v1/fee-structures", {"classSectionId": sec, "academicYear": AY, "lines": [
            {"feeCategoryId": cats["TUITION"], "amount": amounts[c]},
            {"feeCategoryId": cats["TRANSPORT"], "amount": 6000},
            {"feeCategoryId": cats["EXAM"], "amount": 1500}]})["id"]
        api("POST", f"/api/v1/fee-structures/{fsid}/generate-bills", {"dueDate": (TODAY + timedelta(days=20)).isoformat()})
        bills[c] = items(api("GET", "/api/v1/fee-assessments", params={"classSectionId": sec, "size": 100}))
        log(f"   class {c}A: {len(bills[c])} bills")
    state["bills"] = {c: {b["studentId"]: b["id"] for b in lst} for c, lst in bills.items()}
    seq = 0
    for c, lst in bills.items():
        for i, b in enumerate(lst):
            seq += 1
            sid, bid, total = b["studentId"], b["id"], b["totalDue"]
            if b["totalPaid"] or b["adjustmentsTotal"] or b["dueDate"] < TODAY.isoformat():
                continue  # already seeded on an earlier run
            rnd = random.Random(seq)
            pay_day = (TODAY - timedelta(days=rnd.randint(5, 90))).isoformat()
            method = "UPI" if seq % 3 else "CASH"
            ref = f"UPI{4100000 + seq}" if method == "UPI" else None
            def pay(amount, m=method, r=ref):
                api("POST", "/api/v1/fee-payments", {"assessmentId": bid, "amount": amount, "paymentMethod": m,
                                                     "paymentReference": r, "transactionDate": pay_day},
                    headers={"Idempotency-Key": str(uuid.uuid4())})
            if sid == state["aarav"]:
                pay(total / 2, "UPI", "UPI4199001")  # half paid; rest due so the parent can pay in-app
                continue
            if sid == state["diya"]:
                api("POST", f"/api/v1/fee-assessments/{bid}/adjustments",
                    {"type": "CONCESSION", "amount": -2000, "reason": "Sibling concession (second child)"})
                continue
            r = (i * 7 + int(c)) % 10
            amt = total if r < 5 else total / 2 if r < 7 else 0
            if amt:
                pay(amt)
            if r >= 6:
                soft("overdue", api, "PATCH", f"/api/v1/fee-assessments/{bid}",
                     {"dueDate": (TODAY - timedelta(days=rnd.randint(10, 40))).isoformat()})


@step("assessments + results (7A half-yearly, unit test, upcoming test)")
def s_assess():
    sec = state["sec"]["7"]
    studs = state["stu"]["7"]
    ability = {s["id"]: random.uniform(0.45, 0.95) for s in studs}
    ability[state["aarav"]] = 0.86
    created = {}
    for code, sid in state["subj"].items():
        tid = state["emp"][f"t{SUBJECT_TEACHER[code]}"]
        name = dict(SUBJECTS)[code]
        for title, typ, d, mx, term in [
            (f"Half-Yearly Examination - {name}", "EXAM", f"{AY_START}-09-{15 + list(state['subj']).index(code)}", 80, "Half-Yearly"),
            (f"Unit Test 1 - {name}", "TEST", f"{AY_START}-07-{10 + list(state['subj']).index(code)}", 20, "Half-Yearly"),
            (f"Unit Test 3 - {name}", "TEST", (TODAY - timedelta(days=12 + list(state['subj']).index(code))).isoformat(), 20, "Annual"),
        ]:
            a = api("POST", f"/api/v1/class-sections/{sec}/assessments", {"title": title, "type": typ, "subjectId": sid,
                    "assessmentDate": d, "maxMarks": mx, "teacherId": tid, "term": term,
                    "description": "Written paper as per CBSE pattern"})
            res = []
            for s in studs:
                ab = typ != "EXAM" and random.random() < 0.03
                m = max(0, min(mx, round(mx * random.gauss(ability[s["id"]], 0.07))))
                res.append({"studentId": s["id"], "marksObtained": None if ab else m, "absent": ab})
            api("POST", f"/api/v1/assessments/{a['id']}/results", {"results": res})
            created[title] = a["id"]
    # upcoming test (no marks yet)
    up = (TODAY + timedelta(days=6)).isoformat()
    api("POST", f"/api/v1/class-sections/{sec}/assessments", {"title": "Unit Test 4 - Mathematics", "type": "TEST",
        "subjectId": state["subj"]["MATH"], "assessmentDate": up, "maxMarks": 25, "teacherId": state["emp"]["t0"],
        "term": "Annual", "description": "Chapters: Algebraic Expressions, Mensuration"})
    for c in ("6", "8"):
        api("POST", f"/api/v1/class-sections/{state['sec'][c]}/assessments", {"title": "Unit Test 4 - Science", "type": "TEST",
            "subjectId": state["subj"]["SCI"], "assessmentDate": (TODAY + timedelta(days=8)).isoformat(), "maxMarks": 25,
            "teacherId": state["emp"]["t2"], "term": "Annual"})
    chk = soft("publish-check", api, "GET", f"/api/v1/class-sections/{sec}/report-cards/publish-check", params={"term": "Half-Yearly"})
    log(f"   publish-check: {json.dumps(chk)[:300]}")
    api("POST", f"/api/v1/class-sections/{sec}/report-cards/publish", {"term": "Half-Yearly"})


@step("payroll")
def s_payroll():
    sal = {"t0": (32000, 6000, 2400), "t1": (30000, 5500, 2200), "t2": (31000, 5800, 2300), "t3": (29000, 5200, 2100),
           "accountant": (24000, 4000, 1800), "driver": (15000, 2000, 900), "peon": (11000, 1500, 600)}
    for k, (b, a, d) in sal.items():
        api("POST", "/api/v1/salary-structures", {"employeeId": state["emp"][k], "basic": b, "allowances": a,
                                                  "deductions": d, "effectiveFrom": f"{AY_START}-04-01"})
    api("POST", "/api/v1/salary-structures", {"employeeId": state["principal_id"], "basic": 52000, "allowances": 10000,
                                              "deductions": 4200, "effectiveFrom": f"{AY_START}-04-01"})
    prev = (TODAY.replace(day=1) - timedelta(days=1))
    run = api("POST", "/api/v1/payroll/runs", {"month": prev.month, "year": prev.year})
    run = api("POST", f"/api/v1/payroll/runs/{run['id']}/process") or api("GET", f"/api/v1/payroll/runs/{run['id']}")
    lines = items(api("GET", f"/api/v1/payroll/runs/{run['id']}/lines"))
    payable = [l for l in lines if not l.get("onHold") and not l.get("held")]
    net = sum(float(l.get("netPay") or l.get("net") or 0) for l in payable)
    soft("payroll pay", api, "POST", f"/api/v1/payroll/runs/{run['id']}/pay", {
        "paymentMethod": "BANK_TRANSFER", "paymentReference": f"NEFT-SAL-{prev:%b%Y}".upper(),
        "transactionDate": TODAY.replace(day=1).isoformat(), "expectedPayableLineCount": len(payable), "expectedPayableNet": net})
    # current month: processed but not yet paid
    cur = soft("current run", api, "POST", "/api/v1/payroll/runs", {"month": TODAY.month, "year": TODAY.year})
    if cur:
        soft("process current", api, "POST", f"/api/v1/payroll/runs/{cur['id']}/process")


@step("vendors + expenses")
def s_expenses():
    vend = {v["name"]: v["id"] for v in items(api("GET", "/api/v1/vendors"))}
    if "Mahakal Furniture House" not in vend:
        vend["Mahakal Furniture House"] = api("POST", "/api/v1/vendors", {"name": "Mahakal Furniture House",
            "contactPhone": "9827000101", "address": "Dewas Gate, Ujjain", "upiId": "mahakalfurniture@upi",
            "gstin": "23ABCDE1234F1Z5"})["id"]
    if "Shree Ganesh Electricals" not in vend:
        vend["Shree Ganesh Electricals"] = api("POST", "/api/v1/vendors", {"name": "Shree Ganesh Electricals",
            "contactPhone": "9827000202", "address": "Tower Chowk, Ujjain", "bankAccount": "33001234567",
            "ifsc": "SBIN0001234", "accountHolderName": "Shree Ganesh Electricals"})["id"]
    cats = items(api("GET", "/api/v1/infra-expense-categories"))
    def cat(name, code):
        for c in cats:
            if c.get("code") == code or c.get("name") == name:
                return c["id"]
        return api("POST", "/api/v1/infra-expense-categories", {"name": name, "code": code})["id"]
    reqs = {r["description"]: r for r in items(api("GET", "/api/v1/infra-expense-requests"))}
    # a second admin (the accountant) approves: the requester may not approve their own request
    acct = api("POST", "/api/v1/auth/login", {"username": "manish", "password": PW}, token="")["token"]
    def get(rid):
        return api("GET", f"/api/v1/infra-expense-requests/{rid}")
    def ensure(desc, cat_id, est):
        r = reqs.get(desc) or api("POST", "/api/v1/infra-expense-requests",
                                  {"categoryId": cat_id, "estimatedAmount": est, "description": desc})
        return get(r["id"])
    r1 = ensure("20 dual desks for Class 7A and 8A", cat("Furniture", "FURNITURE"), 42000)
    rid = r1["id"]
    if r1["status"] in ("DRAFT", "REVISION_REQUESTED"):
        r1 = api("POST", f"/api/v1/infra-expense-requests/{rid}/submit", {"comment": "Old desks are broken", "expectedVersion": r1["version"]}) or get(rid)
        r1 = get(rid)
    if r1["status"] == "SUBMITTED":
        api("POST", f"/api/v1/infra-expense-requests/{rid}/approve", {"comment": "Approved - please get 2 quotes", "expectedVersion": r1["version"]}, token=acct)
        r1 = get(rid)
    if r1["status"] == "APPROVED":
        api("POST", f"/api/v1/infra-expense-requests/{rid}/purchase", {"vendorId": vend["Mahakal Furniture House"],
            "invoiceNumber": "MFH/2026/118", "actualAmount": 40500, "expectedVersion": r1["version"]})
        r1 = get(rid)
    if r1["status"] in ("PURCHASED", "INVOICED"):
        api("POST", f"/api/v1/infra-expense-requests/{rid}/pay", {"paymentMethod": "UPI", "paymentReference": "UPI4300777",
            "transactionDate": (TODAY - timedelta(days=4)).isoformat(), "expectedVersion": r1["version"]}, token=acct)
        r1 = get(rid)
    log(f"   desks request: {r1['status']}")
    r2 = ensure("6 ceiling fans + wiring for Science Lab", cat("Electrical", "ELECTRICAL"), 18500)
    if r2["status"] == "DRAFT":
        api("POST", f"/api/v1/infra-expense-requests/{r2['id']}/submit", {"comment": "Lab is too hot in the afternoons", "expectedVersion": r2["version"]})
    log(f"   fans request: {get(r2['id'])['status']}")


@step("houses + points")
def s_houses():
    for n, col in [("Agni", "#E53935"), ("Prithvi", "#43A047"), ("Jal", "#1E88E5"), ("Vayu", "#FDD835")]:
        api("POST", "/api/v1/houses", {"name": n, "colorHex": col})
    reasons = ["Helped a classmate", "Won the quiz round", "Neat notebook", "Cleanliness drive", "Great answer in class"]
    for c in ("6", "7", "8"):
        for s in state["stu"][c]:
            soft("spot", api, "POST", "/api/v1/houses/spot-recognition",
                 {"studentId": s["id"], "amount": random.choice([5, 10, 10, 15, 20]), "reason": random.choice(reasons)})


@step("announcements + event + rsvp")
def s_comms():
    api("POST", "/api/v1/chat/announcements", {"scope": "SCHOOL", "title": "Winter timings from Monday",
        "body": "Dear parents, from Monday school will start at 8:30 AM and end at 2:10 PM. Buses will run 30 minutes later than usual."})
    api("POST", "/api/v1/chat/announcements", {"scope": "CLASS", "sectionId": state["sec"]["7"], "title": "Half-Yearly report cards are out",
        "body": "Half-Yearly report cards for Class 7A are now available in the app. Parent-teacher meeting on Saturday, 10 AM."})
    sd = TODAY + timedelta(days=10)
    while sd.weekday() == 6 or sd.isoformat() in state.get("holiday_dates", []):
        sd += timedelta(days=1)
    ev = api("POST", "/api/v1/events", {"name": "Annual Sports Day", "description": "Track events, relay races, kho-kho and tug of war. Parents are welcome!",
        "eventDate": sd.isoformat(), "status": "ACTIVE", "category": "SPORTS", "scope": "SCHOOL", "venue": "School Ground",
        "startAt": f"{sd.isoformat()}T03:30:00Z", "endAt": f"{sd.isoformat()}T08:30:00Z", "participationType": "RSVP",
        "inflowEnabled": False, "outflowEnabled": False})
    state["event"] = ev["id"]
    api("POST", "/api/v1/events", {"name": "Science Exhibition", "description": "Students of classes 6-8 present working models.",
        "eventDate": (TODAY + timedelta(days=30)).isoformat(), "status": "ACTIVE", "category": "ACADEMIC", "scope": "SCHOOL",
        "venue": "Main Hall", "participationType": "NONE", "inflowEnabled": False, "outflowEnabled": False})
    for phone in ("9999900002", "9999900005", "9999900008"):
        tok = soft("otp " + phone, otp_login, phone)
        if tok:
            state.setdefault("_tokens", {})[phone] = tok
            soft("rsvp", api, "POST", f"/api/v1/events/{ev['id']}/rsvp", {"status": "ACCEPTED"}, token=tok)


def stomp_send(token, conversation_id, text):
    """Send one chat message over SockJS (xhr transport) + STOMP, the way the app does."""
    sess = uuid.uuid4().hex[:12]
    base = f"{BASE}/ws/{random.randint(100, 999)}/{sess}"
    S.post(base + "/xhr", timeout=10)
    def send(frame):
        r = S.post(base + "/xhr_send", data=json.dumps([frame]), headers={"Content-Type": "text/plain"}, timeout=10)
        r.raise_for_status()
    send(f"CONNECT\naccept-version:1.2\nheart-beat:0,0\nAuthorization:Bearer {token}\nX-School-Id:{state['school_id']}\n\n\x00")
    r = S.post(base + "/xhr", timeout=10)
    if "CONNECTED" not in r.text:
        raise RuntimeError("STOMP connect failed: " + r.text[:300])
    body = json.dumps({"content": text, "clientMessageId": uuid.uuid4().hex})
    send(f"SEND\ndestination:/app/conversations/{conversation_id}/messages\ncontent-type:application/json\n\n{body}\x00")
    time.sleep(0.4)
    send("DISCONNECT\n\n\x00")


@step("teacher <-> parent chat")
def s_chat():
    toks = state.setdefault("_tokens", {})
    t_tok = toks.get("9999900002") or otp_login("9999900002")
    p_tok = otp_login(PARENT_PHONE, pick=("STUDENT", state["aarav"]))
    conv = api("POST", "/api/v1/chat/conversations", {"otherPartyOwnerType": "STUDENT", "otherPartyOwnerId": state["aarav"]}, token=t_tok)
    cid = conv["id"]
    msgs = [(t_tok, "Namaste Gupta ji, Aarav did very well in the Half-Yearly Maths paper - 70 out of 80. Please keep encouraging him."),
            (p_tok, "Thank you sir! He has been practising every evening. Is there anything he should focus on?"),
            (t_tok, "Algebraic expressions need a little more practice. I have shared extra worksheets in class."),
            (p_tok, "Sure sir, we will make sure he completes them. Thank you.")]
    for tok, text in msgs:
        stomp_send(tok, cid, text)
    k_tok = otp_login("9999900009")
    conv2 = api("POST", "/api/v1/chat/conversations", {"otherPartyOwnerType": "STUDENT", "otherPartyOwnerId": state["diya"]}, token=k_tok)
    stomp_send(k_tok, conv2["id"], "Hello, Diya has been selected for the inter-school Hindi debate. Practice sessions start next week after school.")
    p2 = otp_login(PARENT_PHONE, pick=("STUDENT", state["diya"]))
    stomp_send(p2, conv2["id"], "That's wonderful news, ma'am! She is very excited. Thank you.")


@step("bus + morning trip")
def s_bus():
    bus = api("POST", "/api/v1/transport/buses", {"name": "Bus 1 - Freeganj Route", "registrationNumber": "MP13 P 4521",
              "capacity": 40, "defaultDriverId": state["emp"]["driver"], "active": True})
    state["bus"] = bus["id"]
    d_tok = otp_login(DRIVER[1])
    riders = [state["aarav"], state["diya"]] + [s["id"] for s in state["stu"]["8"][:4]] + [s["id"] for s in state["stu"]["7"][2:5]]
    trip = api("POST", "/api/v1/transport/trips", {"busId": bus["id"], "direction": "MORNING"}, token=d_tok)
    for sid in riders:
        soft("board", api, "PUT", f"/api/v1/transport/trips/{trip['id']}/students/{sid}", {"status": "BOARDED"}, token=d_tok)
    now = datetime.now(timezone.utc)
    pts = [(23.1890, 75.7700), (23.1855, 75.7760), (23.1810, 75.7820), (23.1780, 75.7870)]
    soft("locations", api, "POST", f"/api/v1/transport/trips/{trip['id']}/locations", {"points": [
        {"lat": a, "lng": b, "at": (now - timedelta(minutes=8 - 2 * i)).isoformat().replace("+00:00", "Z"),
         "speed": 6.0, "accuracy": 8.0, "heading": 120.0} for i, (a, b) in enumerate(pts)]}, token=d_tok)
    soft("end trip", api, "POST", f"/api/v1/transport/trips/{trip['id']}/end", token=d_tok)
    # the trip home: everyone from the morning boards, bus drives back, children dropped
    rt = api("POST", "/api/v1/transport/trips", {"busId": bus["id"], "direction": "RETURN", "morningTripIds": [trip["id"]]}, token=d_tok)
    for s in rt.get("students", []):
        soft("board", api, "PUT", f"/api/v1/transport/trips/{rt['id']}/students/{s['studentId']}", {"status": "BOARDED"}, token=d_tok)
    soft("start return", api, "POST", f"/api/v1/transport/trips/{rt['id']}/start", token=d_tok)
    soft("locations", api, "POST", f"/api/v1/transport/trips/{rt['id']}/locations", {"points": [
        {"lat": a, "lng": b, "at": (now - timedelta(minutes=8 - 2 * i)).isoformat().replace("+00:00", "Z"),
         "speed": 6.0, "accuracy": 8.0, "heading": 300.0} for i, (a, b) in enumerate(reversed(pts))]}, token=d_tok)
    for s in rt.get("students", []):
        soft("drop", api, "POST", f"/api/v1/transport/trips/{rt['id']}/students/{s['studentId']}/drop", token=d_tok)
    soft("end return", api, "POST", f"/api/v1/transport/trips/{rt['id']}/end", token=d_tok)


STEPS = [s_school, s_terms, s_staff, s_classes, s_curriculum, s_section_subjects, s_students, s_timetable,
         s_attendance, s_staff_att, s_fees, s_assess, s_payroll, s_expenses, s_houses, s_comms, s_chat, s_bus]

if __name__ == "__main__":
    ensure_school()
    only = [a for a in sys.argv[1:] if not a.startswith("--")]
    failed = []
    for st in STEPS:
        try:
            st()
        except Exception as e:  # keep going; a failed step is retried on the next run
            log(f"[FAIL] {st.step_name}: {e}")
            failed.append(st.step_name)
            break  # later steps depend on earlier ones
    state.pop("_admin_token", None); state.pop("_tokens", None)
    save()
    log("\nSchool id: " + state["school_id"])
    log("Failed steps (re-run to retry): " + (", ".join(failed) if failed else "none"))
