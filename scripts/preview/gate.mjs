// The preview-gate merge check (ADR-0004, R-13 and R-14).
import { pathToFileURL } from "node:url"

/**
 * Turns the results of the CI jobs and the preview job into the gate verdict.
 * Fails closed: anything that is not an explicit success fails, and a preview
 * job that was skipped while CI is green also fails (it must run, even to say "no preview").
 * @param {Record<string, string | undefined>} results job results from `needs.<job>.result`: check, test, preview
 * @returns {{ pass: boolean, message: string }} the verdict and a one-line explanation
 */
export function gateResult(results) {
  for (const job of ["check", "test"]) {
    if (results[job] !== "success") {
      return {
        pass: false,
        message: `CI is not green (${job}: ${results[job] ?? "missing"}), so no preview was deployed`,
      }
    }
  }
  if (results.preview === "success") {
    return {
      pass: true,
      message: "Preview deployed and healthy, or not required for this PR",
    }
  }
  return {
    pass: false,
    message: `Preview did not succeed (${results.preview ?? "missing"})`,
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const { pass, message } = gateResult({
    check: process.env.CHECK_RESULT,
    test: process.env.TEST_RESULT,
    preview: process.env.PREVIEW_RESULT,
  })
  if (pass) {
    console.log(message)
  } else {
    console.error(`::error::${message}`)
    process.exit(1)
  }
}
