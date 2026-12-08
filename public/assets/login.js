(function () {
  var q = new URLSearchParams(location.search), m = document.getElementById('msg'), t = '', c = 'err';
  if (q.get('e') === '1') t = 'That password is not right. Please try again.';
  else if (q.get('e') === 'wait') t = 'Too many attempts. Please wait 15 minutes and try again.';
  else if (q.get('e') === 'config') t = 'The dashboard password has not been configured yet (APP_PASSWORD).';
  else if (q.get('out')) { t = 'You have been signed out.'; c = 'info'; }
  if (t) { m.className = 'msg ' + c; m.textContent = t; }
})();
