"""Adapt the pinned LibRaw Emscripten bindings to run under a strict browser CSP.

Keep the upstream JavaScript and WASM intact on disk. At bundle time replace
the two runtime code generators with typed closures for the synchronous wrapper.
"""
from hashlib import sha256


def adapt_raw_module(source):
    # These boundaries and the internal names are specific to the pinned artifact.
    if sha256(source.encode()).hexdigest() != '3de7193a9b1cbaafb118a4d9c14a63e3c7500e74378ac64d7858b59c09fe2805':
        raise ValueError('Review the RAW bindings before changing the Emscripten build.')
    start=source.index('function vn(')
    end=source.index('var hn=',start)
    source=source[:start]+INVOKER+source[end:]
    start=source.index('In=(e,r,t)=>{var n=8,')
    end=source.index(',Hn=e=>',start)
    source=source[:start]+CALLER+source[end:]
    if 'new Function(' in source:
        raise ValueError('Unexpected dynamic code in RAW wrapper')
    return source


# Embind. Wire layouts are [return type, receiver or null, ...parameter types].
# Pr and Cr test dynamic destructors and stack allocation in this build.
INVOKER = """
function Fr(name,types,receiver,invoke,fn,asyncCall){
  if(asyncCall||types.length<2)throw Error("Unexpected LibRaw binding: "+name);
  const [ret,selfType,...args]=types;
  const method=selfType!==null && receiver!==null;
  const dynamic=Pr(types), stack=Cr(types)&&!dynamic;
  return xe(name,function(...values){
    const destructors=dynamic?[]:null;
    const base=stack?M():0;
    const wired=[fn];
    const cleanup=[];
    function push(type,value){
      const wire=type.toWireType(destructors,value);
      wired.push(wire);
      if(!dynamic&&type.destructorFunction)cleanup.push([type,wire]);
    }
    let result;
    try{
      if(method)push(selfType,this);
      for(let i=0;i<args.length;i++)push(args[i],values[i]);
      result=invoke(...wired);
    }finally{
      if(stack)R(base);
      if(dynamic)Sr(destructors);
      else for(const [type,value] of cleanup)type.destructorFunction(value);
    }
    if(!ret.isVoid)return ret.fromWireType(result);
  });
}
"""

# Emval. Incoming values occupy eight-byte argument slots. Wn handles the
# return conversion and ownership of temporary objects just as in the module.
CALLER = """
In=(count,types,kind)=>{
  const [ret,...args]=zn(count,types);
  function caller(handle,methodName,destructorsRef,ptr){
    const a=args.map((type,i)=>type.readValueFromPointer(ptr+8*i));
    let result;
    switch(kind){
      case 0:result=T.toValue(handle)(...a);break;
      case 1:result=T.toValue(handle)[He(methodName)](...a);break;
      case 2:result=Reflect.construct(T.toValue(handle),a);break;
      case 3:result=a[a.length-1];break;
      default:throw Error('Unsupported LibRaw call');
    }
    if(!ret.isVoid)return Wn(ret.toWireType.bind(ret),destructorsRef,result);
  }
  return xn(caller);
}
""".strip()
