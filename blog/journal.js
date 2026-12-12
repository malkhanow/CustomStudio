const feed=document.querySelector('#feed')
if(feed){
 const search=document.querySelector('input[type=search]'),filters=[...document.querySelectorAll('.filters button')]
 const normal=s=>s.toLowerCase().replaceAll('ё','е')
 const render=()=>{
  const keys=normal(search.value.trim()).split(/\s+/)
  const active=filters.find(b=>b.getAttribute('aria-pressed')==='true')||filters[0]
  feed.classList.toggle('filtered',!!search.value.trim()||active!==filters[0])
  for(const a of feed.children)a.hidden=(active!==filters[0]&&a.dataset.cat!==active.textContent)||!keys.every(k=>normal(a.textContent).includes(k))
  document.querySelector('#empty').hidden=!!feed.querySelector('a:not([hidden])')
 }
 filters.forEach(b=>b.onclick=()=>{filters.forEach(x=>x.setAttribute('aria-pressed',String(b===x)));render()})
 search.oninput=render
 document.querySelector('#reset').onclick=()=>{search.value='';filters[0].click();filters[0].scrollIntoView({block:'nearest'});search.focus()}
}