export default {
 async fetch(req,env){
  const url=new URL(req.url)
  if(url.hostname!=='copby.money')return new Response('Not found',{status:404})
  if(['GET','HEAD'].includes(req.method)){
   if(url.pathname==='/' && !req.headers.has('rsc') && !url.searchParams.has('_rsc')){
    if(/MiniPay/i.test(req.headers.get('user-agent') || '') || ['home','spend','buy','sell','transfer','order','help','rate'].includes(url.searchParams.get('mode'))){
     url.protocol='https:'
     url.hostname='celo.copby.money'
     return Response.redirect(url.toString(),302)
    }
    const res=await env.ASSETS.fetch(req)
    if(res.status!==200)return fetch(req)
    const headers=new Headers(res.headers)
    headers.set('Cache-Control','no-cache')
    return new Response(res.body,{status:200,headers})
   }
   if(url.pathname.startsWith('/_copby/'))return env.ASSETS.fetch(req)
  }
  return fetch(req)
 }
}
