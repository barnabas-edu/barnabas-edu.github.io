(function(){
  var btn=document.querySelector('.menu'),nav=document.getElementById('nav');
  function set(open){nav.classList.toggle('open',open);btn.setAttribute('aria-expanded',open);btn.textContent=open?'✕':'☰';btn.setAttribute('aria-label',open?'Menü bezárása':'Menü megnyitása');}
  btn.addEventListener('click',function(){set(!nav.classList.contains('open'));});
  nav.addEventListener('click',function(e){if(e.target.tagName==='A')set(false);});
})();
