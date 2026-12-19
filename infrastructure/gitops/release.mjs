// Output is a candidate values file. No Git, registry or cluster writes.
const [revision,api,web,...rest]=process.argv.slice(2);
if (rest.length || !/^[0-9a-f]{40}$/.test(revision) || api===web ||
    ![api,web].every(x=>/^sha256:[0-9a-f]{64}$/.test(x))) {
  throw Error("Provide a full source SHA and distinct API and web digests");
}
console.log(JSON.stringify({revision,digests:{api,web}},null,2));
