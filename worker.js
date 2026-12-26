import {film} from "./film.js";

// Serve the fast-start MP4 as one resource while storing opaque 8 MiB parts.
// Never read more than a single part into memory when a viewer scrubs.
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname !== "/videos/clockgarden.mp4") return env.ASSETS.fetch(request);
    if (!["GET","HEAD"].includes(request.method)) return new Response(null, {status:405});
    const headers = new Headers({
      "Content-Type": "video/mp4", "Accept-Ranges": "bytes",
      "Cache-Control": "public, max-age=3600", ETag: '"'+film.etag+'"'
    });
    let start=0, end=film.size-1, status=200;
    const validator=request.headers.get("If-Range");
    const range=/^bytes=(\d*)-(\d*)$/i.exec(request.headers.get("Range")||"");
    if (request.method==="GET" && range && (range[1]||range[2]) && (!validator||validator===headers.get("ETag"))) {
      if (range[1]) {
        start=Number(range[1]);
        if (range[2]) end=Math.min(end,Number(range[2]));
      } else start=Math.max(0,film.size-Number(range[2]));
      if (start>end) {
        headers.set("Content-Range","bytes */"+film.size);
        return new Response(null,{status:416,headers});
      }
      status=206;
      headers.set("Content-Range","bytes "+start+"-"+end+"/"+film.size);
    }
    const length=end-start+1;
    headers.set("Content-Length",String(length));
    if (request.method==="HEAD") return new Response(null,{headers});
    const {readable,writable}=new FixedLengthStream(length);
    const writer=writable.getWriter();
    ctx.waitUntil((async()=>{
      try {
        while(start<=end) {
          const index=Math.floor(start/film.chunk), offset=start%film.chunk;
          const size=Math.min(film.chunk-offset,end-start+1);
          const res=await env.ASSETS.fetch(new URL("/parts/"+index,url).href);
          if(!res.ok) throw new Error("Missing film part "+index);
          const bytes=new Uint8Array(await res.arrayBuffer(),offset,size);
          await writer.write(bytes);
          start+=size;
        }
        await writer.close();
      } catch(e) { await writer.abort(e).catch(()=>{}); }
    })());
    return new Response(readable,{status,headers});
  }
};
