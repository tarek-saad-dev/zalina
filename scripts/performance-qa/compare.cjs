// Exact-head provenance is not yet established by this harness. Refuse to
// produce a comparison that could be mistaken for authorized evidence.
console.error('Comparison disabled: trusted checkout/build/server provenance is not implemented.');
process.exitCode = 1;
