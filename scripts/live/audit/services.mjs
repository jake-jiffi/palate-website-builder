// Services that can answer 200, which means OK, for a message that failed, and say so only in the body. A form that
// checks nothing but the status then tells somebody their message went. Each was read in its own source or reference on
// 27 December 2026. Add one only with where it says so: most form services answer 400 or more, and a form that trusts
// the status is right to.
export const QUIET = [
  // create_feedback() hands every result to rest_ensure_response(), 'mail_failed' among them, with no status of its own.
  // Read in its code, and not seen in a live answer.
  // https://github.com/rocklobster-in/contact-form-7/blob/master/includes/rest-api.php and submission.php beside it
  { name: 'Contact Form 7 on WordPress', test: /\/contact-form-7\/v1\/contact-forms\/\d+\/feedback\b/i, yes: { status: 'mail_sent' }, no: { status: 'mail_failed', message: 'There was an error trying to send your message. Please try again later.' } },
  // wp_send_json_error() sends { success: false }, and sets a status only when it's given one. Whether it's given one is up
  // to whichever plugin answers the form, so a site can be fine. It's only ever a question.
  // https://github.com/WordPress/WordPress/blob/master/wp-includes/functions.php, wp_send_json_error() and wp_send_json()
  { name: 'WordPress', test: /\/wp-admin\/admin-ajax\.php\b/i, yes: { success: true, data: { message: 'Sent.' } }, no: { success: false, data: { message: "It wasn't sent." } } },
  // A script answers with a TextOutput, and the reference lists no way to give one a status, so a script that catches its
  // own error can only say so in the words. That's a reading of the reference. No line in it says so. The Workspace
  // address, /a/macros/<domain>/s/<id>/exec, is from memory: nobody found it in Google's documentation.
  // https://developers.google.com/apps-script/reference/content/text-output
  { name: 'Google Apps Script', test: /^https:\/\/script\.google\.com\/(?:macros|a\/macros\/[^/]+|a\/[^/]+\/macros)\/s\//i, yes: {}, no: {} },
];
export const quiet = address => QUIET.find(one => one.test.test(address));
