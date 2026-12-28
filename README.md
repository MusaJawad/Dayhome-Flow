<h1 align="center">DayhomeFlow</h1>

<p align="center">
  Attendance for Calgary dayhomes that fills in the monthly invoice for you.<br>
  <a href="https://dayhome-flow.vercel.app"><b>Try it live</b></a>
</p>

<a href="https://dayhome-flow.vercel.app"><img src="docs/images/home.jpg" alt="The DayhomeFlow homepage"></a>

## Still on paper? Take a photo

![The scanner reading a handwritten sign-in sheet and filling in the invoice](docs/images/scanner.gif)

A lot of dayhomes still use a paper sign-in sheet, so I trained a handwriting model to read them.
It runs in the browser, so the photo never leaves your device. If it isn't sure about something, it asks.

Try it on the [homepage](https://dayhome-flow.vercel.app/#paper). You write a time and it reads it.

- 5.2 million parameters, 10 MB, trained from scratch in PyTorch.
- 1,811 of 1,984 days right on made-up agency forms. 7 were wrong without a warning.
- On the agency's form, a second model double-checks the times. That one is
  [PP-OCRv6](https://github.com/PaddlePaddle/PaddleOCR) by Baidu, not mine. I cut it down from 21 MB to 6 MB.

[How the scanner works, all the scores, and how to train it](ml/scan/README.md)

## The rest of the app

| Tap kids in and out | Catch missing times | Download the invoice |
| :---: | :---: | :---: |
| <img src="dayhomeflow-client/public/demos/tap.jpg" height="420" alt="Today page with drop off and pick up buttons"> | <img src="dayhomeflow-client/public/demos/fix.jpg" height="420" alt="Invoice page pointing out a missing pick-up time"> | <img src="dayhomeflow-client/public/demos/send.jpg" width="420" alt="The finished Excel invoice"> |

It does hours and attendance, not dollar amounts. All the names in these pictures are made up.

## How it's built

```mermaid
flowchart LR
    B["Browser<br>React + TypeScript"] -->|JSON| A["API<br>ASP.NET Core"]
    A --> D[("PostgreSQL")]
    A --> X["Excel invoice<br>ClosedXML"]
    B --> S["Scanner<br>ONNX Runtime Web"]
```

| Folder | What's in it |
| --- | --- |
| [`dayhomeflow-client`](dayhomeflow-client) | The website, in React, TypeScript and Vite. Hosted on Vercel. |
| [`DayhomeFlowApi`](DayhomeFlowApi) | The API, in C# with ASP.NET Core and EF Core. Runs in Docker on Render. |
| [`ml/scan`](ml/scan) | Training and testing for the scanner, in Python. |
| [`docs`](docs) | Setting up emails and the invoice form. |

Every account only sees its own records. Passwords are hashed with BCrypt, logins are rate limited, and
keys are kept out of the code.

## Run it yourself

You need the [.NET 10 SDK](https://dotnet.microsoft.com/download) and [Node.js](https://nodejs.org).

Start the API. It makes its own SQLite database the first time.

```
cd DayhomeFlowApi
dotnet user-secrets set "Jwt:Key" "any random text that is 32 characters or longer"
dotnet run
```

Then start the website in a second terminal, and open http://localhost:5173.

```
cd dayhomeflow-client
cp .env.example .env
npm install
npm run dev
```

## About

Made by Musa Jawad in Calgary. [Portfolio](https://musa-jawad-portfolio.vercel.app) ·
[LinkedIn](https://www.linkedin.com/in/musa-jawad-208807239/)

The invoice form belongs to the Calgary & Region Family Day Home Agency. DayhomeFlow isn't part of the agency,
so the form isn't in this repo. Without it, the app fills in a plain practice form ([setup](docs/invoice-form.md)).
