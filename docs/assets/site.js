// Smart Gurukul marketing site: mobile nav, first-touch attribution, demo / website-services request
// form. No dependencies, no analytics or third-party scripts.
(function () {
  var header = document.querySelector('.site-header');
  var menuBtn = document.querySelector('.menu-btn');
  if (header && menuBtn) {
    menuBtn.addEventListener('click', function () {
      var open = header.classList.toggle('open');
      menuBtn.setAttribute('aria-expanded', String(open));
    });
  }

  var year = document.getElementById('year');
  if (year) year.textContent = String(new Date().getFullYear());

  // First touch of this visit (sessionStorage, so it ends with the tab): the page the visitor landed on,
  // the site that sent them (host name only) and any campaign tag. It is sent only with a demo or
  // website request, inside the existing sourcePage field (see privacy.html).
  var FIRST_KEY = 'sg_first';
  var first = null;
  try { first = JSON.parse(sessionStorage.getItem(FIRST_KEY) || 'null'); } catch (e) { first = null; }
  if (!first || typeof first !== 'object') {
    first = { land: location.pathname };
    try {
      var refHost = document.referrer ? new URL(document.referrer).hostname : '';
      if (refHost && !/(^|\.)smartgurukul\.org$/i.test(refHost)) first.ref = refHost;
    } catch (e) { /* no or unreadable referrer */ }
    try {
      var params = new URLSearchParams(location.search);
      ['utm_source', 'utm_medium', 'utm_campaign'].forEach(function (k) {
        var v = (params.get(k) || '').replace(/\s+/g, ' ').trim().slice(0, 60);
        if (v) first[k] = v;
      });
    } catch (e) { /* old browser */ }
    try { sessionStorage.setItem(FIRST_KEY, JSON.stringify(first)); } catch (e) { /* storage blocked */ }
  }

  /** "<this page> | land=<first page> | ref=<referrer host> | utm=<source>/<medium>/<campaign>", empty parts
   *  left out, cut to the backend's 200-character limit on sourcePage. */
  function sourcePage() {
    var parts = [location.pathname];
    if (first.land) parts.push('land=' + first.land);
    if (first.ref) parts.push('ref=' + first.ref);
    var utm = [first.utm_source || '', first.utm_medium || '', first.utm_campaign || ''].join('/').replace(/\/+$/, '');
    if (utm) parts.push('utm=' + utm);
    return parts.join(' | ').slice(0, 200);
  }

  var form = document.getElementById('demo-form');
  if (!form) return;

  var API = 'https://api.smartgurukul.org/api/v1/leads';
  var UPLOAD_API = 'https://api.smartgurukul.org/api/v1/leads/onboarding/upload-url';
  var hi = document.documentElement.lang === 'hi';
  // website-services.html reuses this form script, marked with data-request-type="WEBSITE_SERVICES";
  // onboard.html marks it data-request-type="SCHOOL_ONBOARDING" (adds teacher count + list uploads).
  var requestType = form.getAttribute('data-request-type') || 'DEMO';
  var services = requestType === 'WEBSITE_SERVICES';
  var onboarding = requestType === 'SCHOOL_ONBOARDING';
  var msg = {
    required: hi ? 'यह ज़रूरी है' : 'This is required',
    phone: hi ? '10 अंकों का मोबाइल नंबर डालें' : 'Enter a 10-digit Indian mobile number',
    email: hi ? 'सही ईमेल डालें' : 'Enter a valid email',
    sending: hi ? 'भेजा जा रहा है…' : 'Sending…',
    ok: hi
      ? (onboarding
          ? 'धन्यवाद! आपके स्कूल की जानकारी मिल गई है। हम इसे जल्द ही Smart Gurukul पर सेट कर देंगे — तैयार होते ही आपको WhatsApp पर सूचना मिलेगी।'
          : 'धन्यवाद! हमारी टीम 1 कार्यदिवस में आपसे संपर्क करेगी।')
      : onboarding
        ? "Thank you! We've received your school's details. We'll set it up on Smart Gurukul soon — you'll get a WhatsApp when it's ready."
        : services
          ? 'Thank you! Our team will call you within 1 working day to discuss your website.'
          : 'Thank you! Our team will call you within 1 working day to set up your demo.',
    fail: hi
      ? 'अभी भेज नहीं पाए। कृपया कुछ मिनट बाद फिर कोशिश करें।'
      : "We couldn't send that right now. Please try again in a few minutes.",
    tooMany: hi
      ? 'बहुत सारे अनुरोध। कृपया थोड़ी देर बाद फिर कोशिश करें।'
      : 'Too many requests from this network. Please try again in a little while.'
  };
  var status = form.querySelector('.form-status');
  var submit = form.querySelector('button[type="submit"]');

  function setErr(input, text) {
    var box = document.getElementById(input.id + '-err');
    input.setAttribute('aria-invalid', text ? 'true' : 'false');
    if (box) box.textContent = text || '';
  }

  function validate() {
    var ok = true;
    ['name', 'schoolName', 'phone'].forEach(function (id) {
      var el = form.elements[id];
      var empty = !el.value.trim();
      setErr(el, empty ? msg.required : '');
      if (empty) ok = false;
    });
    var phone = form.elements.phone;
    var digits = phone.value.replace(/[\s-]/g, '').replace(/^(\+91|0)/, '');
    if (phone.value.trim() && !/^[6-9]\d{9}$/.test(digits)) { setErr(phone, msg.phone); ok = false; }
    var email = form.elements.email;
    if (email.value.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim())) { setErr(email, msg.email); ok = false; }
    else if (!email.value.trim()) setErr(email, '');
    return ok;
  }

  function show(kind, text) {
    status.className = 'form-status ' + kind;
    status.textContent = text;
  }

  // Uploads one optional onboarding list (student or teacher) straight to S3 via a presigned PUT and
  // resolves to its object key. Resolves to null on any problem (no file, not configured, blocked by
  // CORS, network): the lead is still submitted and the team collects the list over WhatsApp, so a
  // failed upload never blocks onboarding.
  function uploadList(inputId) {
    var input = form.elements[inputId];
    var file = input && input.files && input.files[0];
    if (!file) return Promise.resolve(null);
    return fetch(UPLOAD_API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileName: file.name, contentType: file.type || 'application/octet-stream', fileSizeBytes: file.size })
    })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) {
        var d = j && (j.data || j);
        if (!d || !d.uploadUrl) return null;
        return fetch(d.uploadUrl, { method: 'PUT', headers: { 'Content-Type': file.type || 'application/octet-stream' }, body: file })
          .then(function (put) { return put.ok ? d.objectKey : null; });
      })
      .catch(function () { return null; });
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (!validate()) {
      var first = form.querySelector('[aria-invalid="true"]');
      if (first) first.focus();
      return;
    }
    var f = form.elements;
    // Not every form has every field (the website-services form has no state or student count).
    function val(name) { var el = f[name]; return el && el.value.trim() ? el.value.trim() : null; }
    var picked = [].slice.call(form.querySelectorAll('input[name="services"]:checked')).map(function (c) { return c.value; });
    var body = {
      requestType: requestType,
      name: f.name.value.trim(),
      schoolName: f.schoolName.value.trim(),
      role: val('role'),
      phone: f.phone.value.trim(),
      email: val('email'),
      city: val('city'),
      state: val('state'),
      studentCount: val('studentCount'),
      teacherCount: val('teacherCount'),
      studentListKey: null,
      teacherListKey: null,
      services: picked.length ? picked : null,
      budget: val('budget'),
      message: val('message'),
      sourcePage: sourcePage(),
      website: f.website.value
    };
    submit.disabled = true;
    var label = submit.textContent;
    submit.textContent = msg.sending;
    status.className = 'form-status';

    // Onboarding forms may carry a student/teacher list; upload both (best-effort) before the lead.
    var uploads = onboarding
      ? Promise.all([uploadList('studentList'), uploadList('teacherList')])
      : Promise.resolve([null, null]);

    uploads.then(function (keys) {
      body.studentListKey = keys[0];
      body.teacherListKey = keys[1];
      return fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    })
      .then(function (res) {
        if (res.ok) {
          form.reset();
          show('ok', msg.ok);
          if (window.gtag) window.gtag('event', 'generate_lead', { method: services ? 'website_services_form' : 'demo_form' });
        } else if (res.status === 429) {
          show('bad', msg.tooMany);
        } else {
          show('bad', msg.fail);
        }
      })
      .catch(function () { show('bad', msg.fail); })
      .then(function () { submit.disabled = false; submit.textContent = label; });
  });
})();
