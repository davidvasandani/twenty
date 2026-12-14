# HTTP contract

- /.well-known/carddav redirects to /dav/ with method preservation.
- /dav/ exposes the current principal, home and People collection via PROPFIND.
- People supports depth 0/1, addressbook-query and addressbook-multiget with 207 responses.
- .vcf resources accept GET/HEAD, conditional PUT and conditional DELETE.
- Invalid credentials return 401, permission failures 403, absent cards 404 and failed HTTP conditions 412. Missing required edit conditions return 428.
