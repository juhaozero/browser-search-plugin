export const DUCKDUCKGO_END_MARKER_HTML = "<div class=\"uj_CxKzm9Q64HapimO_s\">No more results</div>";

export const DUCKDUCKGO_RESULTS_PAGE_HTML = `<!doctype html><html><body>
  <div id="web_content_wrapper"><div id="react-layout"><div><div>
    <section data-testid="mainline">
      <ol class="react-results--main">
        <li data-layout="organic"><article data-testid="result">
          <h2><a data-testid="result-title-a" href="https://example.com/one">One</a></h2>
        </article></li>
      </ol>
      ${DUCKDUCKGO_END_MARKER_HTML}
    </section>
    <section data-testid="sidebar">Native sidebar</section>
  </div></div></div></div>
</body></html>`;
