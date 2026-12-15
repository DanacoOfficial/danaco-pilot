# Danaco Pilot: Architecture overview

The diagram shows the main parts of the product and the direction of requests. It omits hosts, addresses and implementation details.

```mermaid
flowchart LR
    U([User])
    C0["Mobile app<br/><small>Android</small>"]
    C1["Office hub<br/><small>chat, console, scanning</small>"]
    C2["Administration core<br/><small>skills and assistants</small>"]
    U --> C0
    C0 --> C1
    C0 --> C2
```

| Part | Role |
|---|---|
| Mobile app | Android |
| Office hub | chat, console, scanning |
| Administration core | skills and assistants |
