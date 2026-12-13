export const SCALE=10n**36n;
export function parseDecimal(value,decimals){
 const text=String(value??'').trim();if(!/^\d{1,40}(?:\.\d{1,36})?$/.test(text))throw Error('Enter a positive decimal number without exponent notation.');
 const[whole,fraction='']=text.split('.');if(fraction.length>decimals&&/[1-9]/.test(fraction.slice(decimals)))throw Error('Too many decimal places for this token.');
 const result=BigInt(whole)*10n**BigInt(decimals)+BigInt(fraction.slice(0,decimals).padEnd(decimals,'0')||'0');if(result>=2n**256n)throw Error('Amount is too large.');return result;
}
export function formatDecimal(value,decimals){const scale=10n**BigInt(decimals),fraction=(value%scale).toString().padStart(decimals,'0').replace(/0+$/,'');return(value/scale).toString()+(fraction?'.'+fraction:'');}
export function calculateAmounts({priceQuote,tokenAmount,nativeAmount,edited='token',tokenDecimals=18,quoteDecimals=18}){
 const price=parseDecimal(priceQuote,36);if(price<=0n)throw Error('Starting price must be greater than zero.');let a,b;
 if(edited==='native'){b=parseDecimal(nativeAmount,quoteDecimals);a=b*10n**BigInt(tokenDecimals)*SCALE/(price*10n**BigInt(quoteDecimals));}
 else{a=parseDecimal(tokenAmount,tokenDecimals);b=a*price*10n**BigInt(quoteDecimals)/(10n**BigInt(tokenDecimals)*SCALE);}
 if(a<=0n||b<=0n)throw Error('Amount is too small for the token precision.');if(a>=2n**256n||b>=2n**256n)throw Error('Amount is too large.');
 return {tokenRaw:a,quoteRaw:b,tokenAmount:formatDecimal(a,tokenDecimals),nativeAmount:formatDecimal(b,quoteDecimals),priceQuote:formatDecimal(price,36),resultingPriceQuote:formatDecimal(b*10n**BigInt(tokenDecimals)*SCALE/(a*10n**BigInt(quoteDecimals)),36)};
}
