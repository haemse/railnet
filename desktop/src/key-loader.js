// Keychain access may wait for macOS authorization; never block location reception.
class KeyLoader {
  constructor(){this.revision=0;}
  cancel(){this.revision++;}
  async load(read,decrypt,apply,fail){
    const revision=++this.revision;
    try {
      const {result}=await decrypt(read());
      if(this.revision===revision)apply(result);
    } catch(error) {
      if(this.revision===revision)fail(error);
    }
  }
}
module.exports={KeyLoader};
