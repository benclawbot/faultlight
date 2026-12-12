# The globe's engraved relief

[The texture](../dist/art/relief.webp) is a cartographic light-and-shadow layer. The ocean floor and terrain come from **Natural Earth**, not from the earthquake distribution. Land and ocean shading have been contrast-adjusted separately to make small geographic features visible on the globe. The material is illustrative: its brightness does **not** measure height, earthquake depth or the shape of a subducting plate. It has no effect on event locations, selection or the depth sections.

## Sources and rights

- [Gray Earth with Shaded Relief, Hypsography, and Ocean Bottom](https://www.naturalearthdata.com/downloads/50m-raster-data/50m-gray-earth/) · [source ZIP](https://naturalearth.s3.amazonaws.com/50m_raster/GRAY_50M_SR_OB.zip) · SHA-256 `60da5a9845131f0f74e5bd36a904957143bb2faccb9d01cbbb4a1651317df397`.
- [Natural Earth land, 1:50 million](https://www.naturalearthdata.com/downloads/50m-physical-vectors/50m-land/) · [source ZIP](https://naturalearth.s3.amazonaws.com/50m_physical/ne_50m_land.zip) · SHA-256 `0b8e670cf80dce9cbebe2a193bc44ba5602758c22e1fa603980553646d7ff162`.
- [Natural Earth's terms of use](https://www.naturalearthdata.com/about/terms-of-use/) place both raster and vector datasets in the **public domain**, permitting modification and redistribution.

## Registration and production

The original GeoTIFF covers the globe in WGS 84 (EPSG:4326), 10,800 × 5,400 cells. Its outer edges are west −180°, north +90°, east +180°, south −90°. The 2,560 × 1,280 WebP retains the full extent; sample with `u=(longitude+180)/360` (wrap horizontally) and `v=(90−latitude)/180`. The neutral value is 128. The shipped texture is 547,354 bytes; SHA-256 `a99ab7404dab57702f32ac2a580e21abf3713f30f8b193ae9a3533c2ec77c89e`.

For an equivalent texture, unzip the two archives into an empty working directory. The following commands use GDAL 3.10.3, Node.js and ImageMagick 7.1.1-43. WebP encoding can differ between versions. This is an offline recipe, not a runtime dependency.

```sh
gdal_translate -r lanczos -of PNM -outsize 3072 1536 GRAY_50M_SR_OB.tif relief.pgm
gdal_rasterize -burn 255 -init 0 -ot Byte -of GTiff -ts 3072 1536 -te -180 -90 180 90 ne_50m_land.shp mask.tif
gdal_translate -of PNM mask.tif mask.pgm
node reduce.cjs
magick tone.pgm -resize 2560x1280 -define webp:method=6 -quality 67 relief.webp
```

The `reduce.cjs` step separates broad tones from local engraved detail, wrapping horizontally at the dateline. All detail is derived from the source layer.

```js
const fs=require('node:fs');
const W=3072,H=1536,N=W*H;
const shade=fs.readFileSync('relief.pgm').subarray(-N);
const land=fs.readFileSync('mask.pgm').subarray(-N);
const raw=new Float32Array(N);
for(let i=0;i<N;i++){
 const v=shade[i];
 raw[i]=land[i] ? Math.max(-36,Math.min(39,(v-163)*0.88)) : Math.max(-38, Math.min(38,(v-90)*2.05));
}
function blur(a,r) {
 const b=new Float32Array(N),c=new Float32Array(N),d=1/(2*r+1);
 for(let i=0;i<N;i+=W) {
   let s=0; for(let j=-r;j<=r;j++)s+=a[i+(j+W)%W];
   for(let x=0;x<W;x++){b[i+x]=s*d;s+=a[i+(x+r+1)%W]-a[i+(x-r+W)%W];}
 }
 for(let x=0;x<W;x++) {
   let s=0; for(let j=-r;j<=r;j++)s+=b[x+Math.max(0,j)*W];
   for(let y=0;y<H;y++){c[y*W+x]=s*d;s+=b[x+Math.min(H-1,y+r+1)*W]-b[x+Math.max(0,y-r)*W];}
 }
 return c;
}
const fine=blur(blur(raw,1),2), mid=blur(blur(raw,6),7), broad=blur(blur(raw,24),25);
const result=Buffer.alloc(N);
const infos=[[0,0,0],[0,0,0]];
for(let i=0;i<N;i++) {
 const weighted=land[i] ? 3.5*(raw[i]-fine[i])+1.65*(fine[i]-mid[i])+0.85*(mid[i]-broad[i])+0.36*broad[i] :
         6.4*(raw[i]-fine[i])+3.85*(fine[i]-mid[i])+2.45*(mid[i]-broad[i])+1.12*broad[i];
 const y=Math.round(128+94*Math.tanh(weighted/94)); result[i]=y;
 const stats=infos[land[i]?1:0]; stats[0]++;stats[1]+=y;stats[2]+=y*y;
}
console.log(infos.map(([n,x,xx])=>[n,x/n,Math.sqrt(xx/n-(x/n)**2)]));
fs.writeFileSync('tone.pgm',Buffer.concat([Buffer.from('P5\n'+W+' '+H+'\n255\n'),result]));
```
