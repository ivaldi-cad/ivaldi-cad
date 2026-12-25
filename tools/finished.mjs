// A node test reporter: the name of each test file node ran to its end with nothing failed, a tab and its milliseconds (step GP3b). A file node never
// found, or that stopped itself half way, has no line here, whatever the run's own counts say.
export default async function* (events) {
  for await (const { type, data } of events) if (type === "test:summary" && data.file && data.success) yield `${data.file}\t${data.duration_ms}\n`;
}
