import credits from '../data/photo-credits.json';
export function PhotoCredits() {
  return (
    <article className="planner-page help-page">
      <div className="trip-heading">
        <h1>Photo credits</h1>
        <p>
          Real destination photographs from Wikimedia Commons, resized and cropped for this website.
        </p>
      </div>
      {credits.map((photo) => (
        <section key={photo.slug}>
          <h2>{photo.alt}</h2>
          <p>
            {photo.author} — {photo.license}. Cropped and compressed.
          </p>
          <a href={photo.source} target="_blank" rel="noreferrer">
            Original photograph
          </a>
          {' · '}
          <a href={photo.licenseUrl} target="_blank" rel="noreferrer">
            License
          </a>
        </section>
      ))}
    </article>
  );
}
