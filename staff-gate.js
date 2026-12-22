/* بوابة بسيطة لشاشات الطاقم (عرض تجريبي).
   الباسورد هنا في الكود لأنها نسخة ديمو — في النسخة الحقيقية الباسورد بيتحقق على السيرفر. */
(function (g) {
  'use strict';

  var PASS = 'khat3am';          // باسورد العرض التجريبي
  var KEY = 'khat3am_staff_unlock_v3';
  var TTL = 12 * 60 * 60 * 1000; // 12 ساعة

  function unlocked() {
    try {
      var v = JSON.parse(localStorage.getItem(KEY) || 'null');
      return !!(v && v.until && v.until > Date.now());
    } catch (e) { return false; }
  }
  function unlock() {
    try { localStorage.setItem(KEY, JSON.stringify({ until: Date.now() + TTL })); } catch (e) {}
  }
  function lock() {
    try { localStorage.removeItem(KEY); } catch (e) {}
  }

  var CSS = ''
    + '#kgate{position:fixed;inset:0;z-index:9999;background:rgba(18,24,22,.92);display:flex;align-items:center;justify-content:center;padding:20px}'
    + '#kgate .box{background:#fff;border-radius:18px;padding:22px 20px 18px;max-width:360px;width:100%;text-align:center;'
    + 'font-family:"Cairo","Segoe UI",Tahoma,Arial,sans-serif;color:#17150f;box-shadow:0 20px 60px rgba(0,0,0,.35)}'
    + '#kgate .brand{font-size:26px;font-weight:900;color:#22645b;line-height:1.1}'
    + '#kgate .sub{font-size:12.5px;color:#8a8377;font-weight:700;margin:2px 0 14px}'
    + '#kgate input{width:100%;box-sizing:border-box;font:inherit;font-size:16px;padding:11px 13px;border:1px solid #e8e1d4;'
    + 'border-radius:11px;text-align:center;letter-spacing:.08em}'
    + '#kgate input:focus{outline:none;border-color:#22645b;box-shadow:0 0 0 3px rgba(34,100,91,.12)}'
    + '#kgate button{width:100%;box-sizing:border-box;margin-top:10px;font:inherit;font-weight:800;font-size:15px;padding:12px;'
    + 'border-radius:11px;border:1px solid #22645b;background:#22645b;color:#fff;cursor:pointer}'
    + '#kgate .err{color:#a12c1c;font-size:12.5px;font-weight:700;margin-top:9px;min-height:18px}'
    + '#kgate .note{color:#8a8377;font-size:11px;margin-top:10px;line-height:1.6}';

  var overlay = null;

  function build(onOk) {
    if (overlay) return;
    var st = document.createElement('style');
    st.textContent = CSS;
    document.head.appendChild(st);

    overlay = document.createElement('div');
    overlay.id = 'kgate';
    overlay.innerHTML =
      '<div class="box">' +
        '<div class="brand">ختعم</div>' +
        '<div class="sub">شاشة الطاقم — محتاجة باسورد</div>' +
        '<input id="kgatePass" type="password" inputmode="text" autocomplete="current-password" placeholder="الباسورد">' +
        '<button id="kgateGo" type="button">دخول</button>' +
        '<div class="err" id="kgateErr"></div>' +
        '<div class="note">الباسورد دي بتاعة العرض التجريبي. الشاشات دي للطاقم بس.</div>' +
      '</div>';
    document.body.appendChild(overlay);

    var input = document.getElementById('kgatePass');
    var err = document.getElementById('kgateErr');
    function submit() {
      if (input.value === PASS) {
        unlock();
        overlay.remove();
        overlay = null;
        if (typeof onOk === 'function') onOk();
      } else {
        err.textContent = 'الباسورد غلط';
        input.value = '';
        input.focus();
      }
    }
    document.getElementById('kgateGo').onclick = submit;
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); });
    setTimeout(function () { input.focus(); }, 60);
  }

  g.KGATE = {
    unlocked: unlocked,
    lock: lock,
    require: function (onOk) {
      if (unlocked()) { if (typeof onOk === 'function') onOk(); return true; }
      build(onOk);
      return false;
    }
  };
})(window);
