(function () {
  if (window.__customStudioMetrika) return;
  window.__customStudioMetrika = true;
  (function(m,e,t,r,i,k,a){
    m[i]=m[i]||function(){(m[i].a=m[i].a||[]).push(arguments)};
    m[i].l=1*new Date();
    for(var j=0;j<document.scripts.length;j++){if(document.scripts[j].src===r){return;}}
    k=e.createElement(t),a=e.getElementsByTagName(t)[0],k.async=1,k.src=r,a.parentNode.insertBefore(k,a);
  })(window,document,'script','https://mc.yandex.ru/metrika/tag.js?id=114774745','ym');
  ym(114774745,'init',{ssr:true,defer:true,webvisor:true,clickmap:true,ecommerce:"dataLayer",referrer:document.referrer,url:location.href,accurateTrackBounce:true,trackLinks:true});
  var lastUrl=null;
  function pageview(){
    var url=location.href;
    if(url===lastUrl)return;
    var ref=lastUrl||document.referrer;
    lastUrl=url;
    try{ym(114774745,'hit',url,{referer:ref,title:document.title||'Custom Studio'});}catch(e){}
  }
  window.customStudioMetrikaGoal=function(goal){
    try{ym(114774745,'reachGoal',goal);}catch(e){}
  };
  ['pushState','replaceState'].forEach(function(method){
    var original=history[method];
    history[method]=function(){
      var result=original.apply(this,arguments);
      pageview();
      return result;
    };
  });
  window.addEventListener('popstate',pageview);
  window.addEventListener('hashchange',pageview);
  document.addEventListener('click',function(event){
    var link=event.target&&event.target.closest&&event.target.closest('a[href]');
    if(!link)return;
    var href=link.getAttribute('href')||'';
    var goal=/^tel:/i.test(href)?'phone_click':/^https?:\/\/(?:www\.)?t\.me\//i.test(href)?'telegram_click':/^https?:\/\/(?:www\.)?vk\.com\//i.test(href)?'vk_click':/^https?:\/\/(?:www\.)?max\.ru\//i.test(href)?'max_click':null;
    if(goal)window.customStudioMetrikaGoal(goal);
  },true);
  pageview();
})();
