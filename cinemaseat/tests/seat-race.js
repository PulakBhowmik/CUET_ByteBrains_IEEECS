const URL =
"http://localhost:8090/api/shows/1/seats/3/hold"; // nginx host port (8080 is held by MTAgentService on this box)

async function attempt() {

    const response =
        await fetch(URL, {
            method: "POST"
        });

    return response.status;
}

async function main() {

    const requests =
        Array.from(
          { length: 100 },
          () => attempt()
        );

    const results =
        await Promise.all(requests);

    const success =
        results.filter(
          x => x === 201
        ).length;

    const rejected =
        results.filter(
          x => x === 409
        ).length;

    console.log({
        requests: 100,
        successfulHolds:
            success,
        rejected,
        oversell:
            Math.max(
              success - 1,
              0
            )
    });
}

main();