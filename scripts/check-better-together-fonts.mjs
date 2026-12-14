import {existsSync,readFileSync} from "node:fs";
for(const w of ["Regular","Medium","Bold"]){const file=new URL("../public/fonts/BetterTogether-"+w+".otf",import.meta.url);if(!existsSync(file))throw Error("Missing approved web font: "+w);const b=readFileSync(file);if(b.subarray(0,4).toString()!=="OTTO")throw Error("Invalid OTF file: "+w);}
console.log("Three Better Together OTF assets present");